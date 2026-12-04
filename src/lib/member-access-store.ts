// 회원 접속기록 파일을 Cloud Storage 버킷에 올린다(#164).
// 스크립트·시험이 직접 import 하므로 server-only 와 "@/" 경로를 쓰지 않는다.
// 오류에는 고정 문구만 싣는다(원래 메시지·주소·버킷·객체 이름·회원 데이터 없음).
import { getVercelOidcToken } from "@vercel/oidc";
import type { AuthClient } from "google-auth-library";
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
let cached: { key: string; client: AuthClient } | null = null;

function defaultClient(config: MemberAccessStoreConfig): AuthClient {
  const key = `${config.audience}|${config.serviceAccount}`;
  if (cached?.key !== key) {
    cached = {
      key,
      client: gcpAuthClient(
        {
          audience: config.audience,
          serviceAccount: config.serviceAccount,
          scopes: SCOPES,
        },
        (audience) => getVercelOidcToken({ audience }),
      ),
    };
  }
  return cached.client;
}

function defaultRequest(config: MemberAccessStoreConfig): PutDeps["request"] {
  const client = defaultClient(config);
  return (opts) =>
    client.request({
      url: opts.url,
      method: opts.method,
      params: opts.params,
      data: opts.data,
      headers: opts.headers,
    });
}

// 요청 중에 GCP 접근 토큰을 받아 둔다(캐시가 유효하면 바로 끝난다). 그러면 응답 뒤(after)의 업로드는 캐시된
// 토큰을 쓰고 Vercel OIDC 토큰을 다시 찾지 않는다. 이유: @vercel/oidc 는 운영에서 토큰을 요청 문맥의
// `x-vercel-oidc-token` 머리글에서 읽는데(node_modules/@vercel/oidc/dist/get-vercel-oidc-token-sync.js,
// get-context.js 의 globalThis[Symbol.for("@vercel/request-context")]), 응답이 끝난 뒤에도 그 문맥이 남는지는
// Vercel 런타임 쪽이라 이 저장소에서 확인할 수 없다. 절대 거부하지 않는다(실패는 업로드가 다시 시도하고 기록한다).
export function warmUploadAuth(config: MemberAccessStoreConfig): Promise<void> {
  try {
    return defaultClient(config)
      .getAccessToken()
      .then(
        () => undefined,
        () => undefined,
      );
  } catch {
    return Promise.resolve();
  }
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
