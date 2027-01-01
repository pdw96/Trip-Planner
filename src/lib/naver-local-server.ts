import { logServerError, startMapCall } from "@/lib/server-error";
import "server-only";
import {
  NAVER_LOCAL_MAX,
  type NaverPlace,
  naverLocalItemCount,
  parseNaverLocal,
} from "@/lib/naver-directions";

// NAVER API HUB 지역 검색(#109). 공식 문서: https://api.ncloud-docs.com/docs/naver-api-hub-search-local
// 키는 머리글로만 보낸다(값은 Vercel Production 의 Sensitive 환경 변수). 로그에는 HTTP 상태만 남긴다 — 검색어(장소 이름표)는 쓰지 않는다(#149).
// 회원이 눌러서 부르는 새 길은 바로 앞에서 allowExternalCall(external-call-limit.ts, #332)로 회원별 횟수를 센다.

const LOCAL_URL = "https://naverapihub.apigw.ntruss.com/search/v1/local";
const TIMEOUT_MS = 5000;

export type NaverLocalResult =
  | { ok: true; places: NaverPlace[] }
  | { ok: false; reason: "no-key" | "failed" };

export async function searchNaverLocal(
  query: string,
): Promise<NaverLocalResult> {
  const id = process.env.NAVER_SEARCH_CLIENT_ID;
  const secret = process.env.NAVER_SEARCH_CLIENT_SECRET;
  if (!id || !secret) return { ok: false, reason: "no-key" };
  const url = `${LOCAL_URL}?${new URLSearchParams({ query, display: String(NAVER_LOCAL_MAX) })}`;
  const finish = startMapCall("naver.search");
  let ok = false;
  try {
    const res = await fetch(url, {
      headers: {
        "X-NCP-APIGW-API-KEY-ID": id,
        "X-NCP-APIGW-API-KEY": secret,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logServerError(`[naver] 지역 검색 실패 ${res.status}`);
      return { ok: false, reason: "failed" };
    }
    const body: unknown = await res.json();
    const places = parseNaverLocal(body);
    const items = naverLocalItemCount(body);
    if (items > 0 && places.length === 0) {
      // 결과는 있는데 모두 버렸다(좌표가 한국 밖이거나 형식이 다름). 엉뚱한 곳을 열지 않게 실패로 보인다.
      logServerError(`[naver] 지역 검색 결과를 읽지 못함 ${items}건`);
      return { ok: false, reason: "failed" };
    }
    ok = true;
    return { ok: true, places };
  } catch (error) {
    logServerError(
      "[naver] 지역 검색 실패",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, reason: "failed" };
  } finally {
    finish(ok);
  }
}
