import { logServerError, startMapCall } from "@/lib/server-error";
import "server-only";
import type { LatLng } from "@/lib/geo";
import {
  KAKAO_PAGE_SIZE,
  type KakaoPlace,
  parseKakaoKeyword,
} from "@/lib/kakao-local";
import { parseKakaoRegionCode } from "@/lib/kakao-region";
import { type KakaoLegResult, parseKakaoTransit } from "@/lib/kakao-transit";
import { encodePolyline } from "@/lib/polyline";

// 카카오 로컬·길찾기 REST API 호출(#287). 공식 문서:
// - 키워드 검색: https://developers.kakao.com/docs/latest/ko/local/dev-guide#search-by-keyword
// - 좌표로 행정구역정보 변환: 같은 문서 coord2regioncode
// - 대중교통 경로: https://developers.kakao.com/docs/latest/ko/kakaomap/rest-api
// 키는 머리글로만 보낸다(값은 Vercel Production 의 Sensitive 환경 변수). 로그에는 HTTP 상태·카카오 오류 code·오류 이름만 남긴다 —
// 검색어·장소 이름·좌표는 쓰지 않는다. 켜짐(kakaoMapsEnabled) 확인은 부르는 쪽이 한다.
// 회원이 눌러서 부르는 새 길은 바로 앞에서 allowExternalCall(external-call-limit.ts, #332)로 회원별 횟수를 센다.

const KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json";
const REGION_URL = "https://dapi.kakao.com/v2/local/geo/coord2regioncode.json";
const TRANSIT_URL = "https://dapi.kakao.com/v2/routing/publictraffic";
const TIMEOUT_MS = 5000;

type Tag = "장소 검색" | "지역" | "대중교통";

function restKey(): string | null {
  const key = process.env.KAKAO_REST_API_KEY;
  return key ? key : null;
}

// 카카오 오류 본문의 code(예: 무료량 초과 -10)만 꺼낸다. 본문 전체는 쓰지 않는다.
async function errorCode(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    const code =
      typeof body === "object" && body !== null
        ? (body as { code?: unknown }).code
        : undefined;
    return typeof code === "number" ? ` ${code}` : "";
  } catch {
    return "";
  }
}

// 성공이면 본문, 아니면 null(로그는 여기서 남긴다).
async function kakaoGet(
  tag: Tag,
  key: string,
  url: string,
): Promise<{ body: unknown } | null> {
  try {
    const res = await fetch(url, {
      headers: { Authorization: `KakaoAK ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      logServerError(
        `[kakao] ${tag} 실패 ${res.status}${await errorCode(res)}`,
      );
      return null;
    }
    return { body: (await res.json()) as unknown };
  } catch (error) {
    logServerError(
      `[kakao] ${tag} 실패`,
      error instanceof Error ? error.name : "unknown",
    );
    return null;
  }
}

export type KakaoKeywordResult =
  | { ok: true; places: KakaoPlace[]; isEnd: boolean }
  | { ok: false; reason: "no-key" | "failed" };

// near: 이 점 주변(반경 m)에서 찾는다(좌표 새로 받기, ③). 공식 문서의 x·y·radius(최대 20000). 정렬은 기본(정확도순)이다 —
// 2026-12-18 실제 응답으로 10곳(시장·역·관광지·체인점)의 좌표를 0~550m 틀리게 두고 다시 찾으면 정확도순은 모두 1번째,
// 거리순(sort=distance)은 큰 장소(기장시장·서울역 등)를 이름이 들어간 근처 가게 15곳에 밀려 못 찾았다. 체인점은 카카오 이름에
// 지점명이 붙어("스타벅스 강남서초초교점") 정확도순으로도 1번째다.
export async function searchKakaoKeyword(
  query: string,
  page: number,
  near?: { lat: number; lng: number; radius: number },
): Promise<KakaoKeywordResult> {
  const key = restKey();
  if (!key) return { ok: false, reason: "no-key" };
  const params = new URLSearchParams({
    query,
    page: String(page),
    size: String(KAKAO_PAGE_SIZE),
  });
  if (near) {
    params.set("x", String(near.lng));
    params.set("y", String(near.lat));
    params.set("radius", String(Math.min(20000, Math.max(0, near.radius))));
  }
  const finish = startMapCall("kakao.local");
  const res = await kakaoGet("장소 검색", key, `${KEYWORD_URL}?${params}`);
  finish(res !== null);
  if (!res) return { ok: false, reason: "failed" };
  const { places, isEnd } = parseKakaoKeyword(res.body);
  return { ok: true, places, isEnd };
}

// 좌표의 시군구 코드(5자리). 바다처럼 행정구역이 없으면 sggCode null.
export async function fetchKakaoRegionCode(
  at: LatLng,
): Promise<{ ok: true; sggCode: string | null } | { ok: false }> {
  const key = restKey();
  if (!key) return { ok: false };
  const params = new URLSearchParams({ x: String(at.lng), y: String(at.lat) });
  const finish = startMapCall("kakao.local");
  const res = await kakaoGet("지역", key, `${REGION_URL}?${params}`);
  finish(res !== null);
  if (!res) return { ok: false };
  return { ok: true, sggCode: parseKakaoRegionCode(res.body) };
}

// 두 점 사이 대중교통(출발 시각 인자 없음). 무료량 초과(-10)·시간 초과·키 없음은 { ok: false }.
export async function fetchKakaoTransit(
  from: LatLng,
  to: LatLng,
): Promise<{ ok: true; result: KakaoLegResult } | { ok: false }> {
  const key = restKey();
  if (!key) return { ok: false };
  const params = new URLSearchParams({
    start_x: String(from.lng),
    start_y: String(from.lat),
    end_x: String(to.lng),
    end_y: String(to.lat),
  });
  const finish = startMapCall("kakao.transit");
  const res = await kakaoGet("대중교통", key, `${TRANSIT_URL}?${params}`);
  const result = res ? parseKakaoTransit(res.body, encodePolyline) : null;
  finish(result !== null && result.kind !== "failed");
  if (!res || !result) return { ok: false };
  if (result.kind === "failed") {
    const status =
      typeof res.body === "object" && res.body !== null
        ? (res.body as { status?: unknown }).status
        : undefined;
    logServerError(
      `[kakao] 대중교통 실패 ${typeof status === "string" ? status.slice(0, 40) : "응답 형식"}`,
    );
  }
  return { ok: true, result };
}
