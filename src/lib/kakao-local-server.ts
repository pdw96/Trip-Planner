import { logServerError } from "@/lib/server-error";
import "server-only";
import {
  KAKAO_PAGE_SIZE,
  type KakaoPlace,
  parseKakaoKeyword,
} from "@/lib/kakao-local";

// 카카오 로컬 키워드 검색. 공식 문서: https://developers.kakao.com/docs/latest/ko/local/dev-guide#search-by-keyword
// 키는 머리글로만 보낸다(값은 Vercel Production 의 Sensitive 환경 변수). 로그에는 HTTP 상태·오류 이름만 남긴다 — 검색어·장소 이름은 쓰지 않는다.

const KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json";
const TIMEOUT_MS = 5000;

export type KakaoKeywordResult =
  | { ok: true; places: KakaoPlace[]; isEnd: boolean }
  | { ok: false; reason: "no-key" | "failed" };

export async function searchKakaoKeyword(
  query: string,
  page: number,
): Promise<KakaoKeywordResult> {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return { ok: false, reason: "no-key" };
  const url = `${KEYWORD_URL}?${new URLSearchParams({
    query,
    page: String(page),
    size: String(KAKAO_PAGE_SIZE),
  })}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `KakaoAK ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logServerError(`[kakao] 장소 검색 실패 ${res.status}`);
      return { ok: false, reason: "failed" };
    }
    const body: unknown = await res.json();
    const { places, isEnd } = parseKakaoKeyword(body);
    return { ok: true, places, isEnd };
  } catch (error) {
    logServerError(
      "[kakao] 장소 검색 실패",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, reason: "failed" };
  }
}
