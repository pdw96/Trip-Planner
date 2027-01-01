import {
  SETTINGS_FIELDS,
  saveActual,
  saveBudgetSettings,
  saveDone,
} from "@/app/trips/save-service";
import { isUuid } from "@/lib/ids";
import { sameOrigin } from "@/lib/save-origin";

const maxBytes = 8192;
function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
const fail = (status: number) => json({ ok: false }, status);

// Content-Length가 없는 요청도 읽는 도중에 제한한다.
async function input(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > maxBytes) return null;
      bytes.set(value, size);
      size += value.length;
    }
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
    );
  } finally {
    await reader.cancel();
  }
}

export async function handleSave(
  request: Request,
  id: string,
  getCurrentUser: () => Promise<{ id: string } | null>,
) {
  if (!sameOrigin(request)) return fail(403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return fail(415);

  if (!isUuid(id)) return fail(404);
  const data = await input(request).catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data))
    return fail(400);
  try {
    const user = await getCurrentUser();
    if (!user) return fail(401);
    if (data.kind === "settings") {
      const form = new FormData();
      for (const key of [...SETTINGS_FIELDS, "sharedDirty", "myDirty"]) {
        if (!(key in data)) continue;
        if (typeof data[key] !== "string") return fail(400);
        form.set(key, data[key]);
      }
      const result = await saveBudgetSettings(user, id, form);
      return result ? json(result) : fail(404);
    }
    if (typeof data.item !== "string" || !isUuid(data.item)) return fail(400);
    if (data.kind === "done" && typeof data.done === "boolean")
      return json(await saveDone(user, id, data.item, data.done));
    if (
      data.kind === "actual" &&
      (data.side === "shared" || data.side === "mine") &&
      typeof data.amount === "string" &&
      typeof data.currency === "string"
    )
      return json(
        await saveActual(
          user,
          id,
          data.item,
          data.side,
          data.amount,
          data.currency,
        ),
      );
    return fail(400);
  } catch {
    return fail(500);
  }
}
