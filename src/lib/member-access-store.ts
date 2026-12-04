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
  timeout: number;
};

type RequestFn = (opts: PutRequest) => Promise<unknown>;

export type PutDeps = {
  request?: RequestFn;
  // 업로드 전에 기다릴 일(warmUploadAuth 의 토큰 받기). 기다리는 시간도 전체 상한 안에 든다. 거부해도 업로드는 진행한다.
  waitFor?: Promise<unknown>;
  // 시험이 전체 상한을 줄일 때만 쓴다.
  deadlineMs?: number;
};

// 멈춘 GCS·STS 호출이 응답 뒤 작업(after)이나 탈퇴 버튼을 함수 최대 실행 시간까지 붙잡지 않게 하는 상한.
// UPLOAD_TIMEOUT_MS 는 업로드 요청 자체(gaxios `timeout`, node_modules/gaxios/build/cjs/src/common.d.ts)에 건다.
// 그 앞의 토큰 교환은 이 값이 닿지 않는다: google-auth-library 의 StsCredentials 는 따로 만든 Gaxios 를 쓴다
// (node_modules/google-auth-library/build/src/auth/oauth2common.js). 그래서 토큰 교환(요청 중 미리 받아 둔
// warmUploadAuth 를 기다리는 시간 포함)까지 전체를 UPLOAD_DEADLINE_MS 로 한 번 더 묶는다(넘으면 실패로 보고, 늦게 끝난 업로드는 새 객체 하나가 더 생길 뿐이다).
export const UPLOAD_TIMEOUT_MS = 10_000;
const UPLOAD_DEADLINE_MS = 30_000;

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

function defaultRequest(config: MemberAccessStoreConfig): RequestFn {
  const client = defaultClient(config);
  return (opts) =>
    client.request({
      url: opts.url,
      method: opts.method,
      params: opts.params,
      data: opts.data,
      headers: opts.headers,
      timeout: opts.timeout,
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
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = deps?.request ?? defaultRequest(config);
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("deadline")),
        deps?.deadlineMs ?? UPLOAD_DEADLINE_MS,
      );
    });
    const upload = (async () => {
      await deps?.waitFor?.catch(() => undefined);
      return request({
        url: `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(config.bucket)}/o`,
        method: "POST",
        params: {
          uploadType: "media",
          name: objectName,
          ifGenerationMatch: "0",
        },
        data: body,
        headers: { "Content-Type": "application/json" },
        timeout: UPLOAD_TIMEOUT_MS,
      });
    })();
    await Promise.race([upload, deadline]);
  } catch {
    throw new LoggableError("[member-access] 업로드 실패");
  } finally {
    clearTimeout(timer);
  }
}
