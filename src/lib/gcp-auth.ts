// Vercel OIDC → GCP Workload Identity → 서비스 계정 가장 인증(#146, #164).
// DB 연결(db-connect.ts)과 접속기록 버킷 업로드(member-access-store.ts)가 함께 쓴다.
// 스크립트가 Node 타입 지우기로 직접 import 하므로 지울 수 없는 TS 문법과 server-only 를 쓰지 않는다.
import { type AuthClient, ExternalAccountClient } from "google-auth-library";

export type GcpAuthOptions = {
  audience: string;
  serviceAccount: string;
  scopes?: string[];
};

export function gcpAuthClient(
  opts: GcpAuthOptions,
  getToken: (audience: string) => Promise<string>,
): AuthClient {
  const client = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: opts.audience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${opts.serviceAccount}:generateAccessToken`,
    subject_token_supplier: {
      getSubjectToken: () => getToken(opts.audience),
    },
    ...(opts.scopes ? { scopes: opts.scopes } : {}),
  });
  if (!client) throw new Error("GCP 인증을 만들 수 없습니다.");
  return client;
}
