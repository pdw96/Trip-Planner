import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import {
  accessRecordBody,
  recordObjectName,
  withdrawnRecordBody,
} from "./member-access-record.ts";
import { putRecord } from "./member-access-store.ts";

test("접속·탈퇴 기록 HTTP 전송은 객체별 본문을 보존하고 덮어쓰지 않는다", async (t) => {
  const objects = new Map();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const name = url.searchParams.get("name");
    let body = "";
    for await (const chunk of req) body += chunk;
    if (
      req.method !== "POST" ||
      url.pathname !== "/upload/storage/v1/b/fixture/o" ||
      url.searchParams.get("uploadType") !== "media" ||
      url.searchParams.get("ifGenerationMatch") !== "0" ||
      req.headers["content-type"] !== "application/json" ||
      !name
    )
      return res.writeHead(400).end();
    if (objects.has(name)) return res.writeHead(412).end();
    objects.set(name, body);
    res.writeHead(200).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const config = {
    bucket: "fixture",
    audience: "fixture",
    serviceAccount: "fixture",
  };
  const request = async ({ url, params, method, headers, data, timeout }) => {
    const path = new URL(url).pathname;
    const dest = new URL(`http://127.0.0.1:${server.address().port}`);
    dest.pathname = path;
    dest.search = new URLSearchParams(params).toString();
    const res = await fetch(dest, {
      method,
      headers,
      body: data,
      signal: AbortSignal.timeout(timeout),
      redirect: "error",
    });
    await res.text();
    if (!res.ok) throw new Error("fixture rejected upload");
  };
  const now = new Date();
  const expected = new Map();
  for (let i = 0; i < 64; i++) {
    const id = randomUUID();
    expected.set(
      recordObjectName("access", now, randomUUID()),
      accessRecordBody(id, "192.0.2.1", now),
    );
    expected.set(
      recordObjectName("withdrawn", now, randomUUID()),
      withdrawnRecordBody(id, "test@example.invalid", now),
    );
  }
  await Promise.all(
    [...expected].map(([key, body]) =>
      putRecord(config, key, body, { request }),
    ),
  );
  await assert.rejects(
    putRecord(config, expected.keys().next().value, "{}", { request }),
    /업로드 실패/,
  );
  assert.deepEqual(objects, expected);
});
