// 회원 접속기록 파일을 Cloud Storage 버킷에 올린다(#164).
// 스크립트·시험이 직접 import 하므로 server-only 와 "@/" 경로를 쓰지 않는다.
// 오류에는 고정 문구만 싣는다(원래 메시지·주소·버킷·객체 이름·회원 데이터 없음).
import { getVercelOidcToken } from "@vercel/oidc";
import { gcpAuthClient } from "./gcp-auth.ts";
import { LoggableError } from "./log-scrub.ts";

export type MemberAccessStoreConfig = {
  bucket: string;
  audience: string;
  serviceAccount: string;
};

export type PutRequest = {
  url: string;
  method: "POST";
  params: Record<string, string>;
  data: string;
  headers: Record<string, string>;
};

export type PutDeps = {
  request: (opts: PutRequest) => Promise<unknown>;
};

export function memberAccessStoreConfig(
  env: Record<string, string | undefined>,
): MemberAccessStoreConfig | null | "misconfigured" {
  if (env.VERCEL_ENV !== "production") return null;
  const bucket = env.MEMBER_ACCESS_BUCKET;
  const audience = env.GCP_WIF_AUDIENCE;
  const serviceAccount = env.GCP_SERVICE_ACCOUNT_EMAIL;
  if (!bucket || !audience || !serviceAccount) return "misconfigured";
  return { bucket, audience, serviceAccount };
}

const SCOPES = ["https://www.googleapis.com/auth/devstorage.read_write"];

// 토큰 캐시를 위해 클라이언트는 한 번만 만든다.
let cached: { key: string; request: PutDeps["request"] } | null = null;

function defaultRequest(config: MemberAccessStoreConfig): PutDeps["request"] {
  const key = `${config.audience}|${config.serviceAccount}`;
  if (cached?.key !== key) {
    const client = gcpAuthClient(
      {
        audience: config.audience,
        serviceAccount: config.serviceAccount,
        scopes: SCOPES,
      },
      (audience) => getVercelOidcToken({ audience }),
    );
    cached = {
      key,
      request: (opts) =>
        client.request({
          url: opts.url,
          method: opts.method,
          params: opts.params,
          data: opts.data,
          headers: opts.headers,
        }),
    };
  }
  return cached.request;
}

export async function putRecord(
  config: MemberAccessStoreConfig,
  objectName: string,
  body: string,
  deps?: PutDeps,
): Promise<void> {
  try {
    const request = deps?.request ?? defaultRequest(config);
    await request({
      url: `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(config.bucket)}/o`,
      method: "POST",
      params: {
        uploadType: "media",
        name: objectName,
        ifGenerationMatch: "0",
      },
      data: body,
      headers: { "Content-Type": "application/json" },
    });
  } catch {
    throw new LoggableError("[member-access] 업로드 실패");
  }
}
