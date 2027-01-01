// 카카오 로컬 키워드 검색(국내 여행). 응답을 후보로 다듬고, 카카오맵 링크를 만든다.
// 좌표·이름은 모두 카카오 값이다(Google·네이버 값과 섞지 않는다).
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

// places.ts 의 PlaceCategoryCode 와 같은 값(순수 모듈이라 다시 적는다).
export type PlaceCategoryCode = "lodging" | "sight" | "food" | "cafe" | "etc";

export type KakaoPlace = {
  kakaoPlaceId: string;
  name: string;
  address: string;
  category: PlaceCategoryCode;
  lat: number;
  lng: number;
};

// 검색 Route Handler(POST /trips/<id>/kakao-places)의 응답. 브라우저 검색칸도 이 모양으로 읽는다.
// 좌표는 보내지 않는다(넣을 때 서버가 같은 검색을 다시 불러 받는다).
export type KakaoPlacesResponse =
  | {
      ok: true;
      places: {
        kakaoPlaceId: string;
        name: string;
        address: string;
        category: string;
      }[];
      isEnd: boolean;
    }
  | { ok: false };

export const KAKAO_PAGE_SIZE = 15;
export const KAKAO_PAGE_MAX = 45;
export const KAKAO_QUERY_MAX = 100;
export const KAKAO_PLACE_ID_PATTERN = /^\d{1,20}$/;

const CATEGORY: Readonly<Record<string, PlaceCategoryCode>> = {
  FD6: "food",
  CE7: "cafe",
  AD5: "lodging",
  AT4: "sight",
  CT1: "sight",
};

export function kakaoCategory(code: string): PlaceCategoryCode {
  return Object.hasOwn(CATEGORY, code) ? CATEGORY[code] : "etc";
}

function text(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

// x/y 는 문자열 WGS84(경도/위도). 한국 범위 밖이면 null.
function degrees(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function parseKakaoKeyword(body: unknown): {
  places: KakaoPlace[];
  isEnd: boolean;
} {
  if (typeof body !== "object" || body === null) {
    return { places: [], isEnd: true };
  }
  const { meta, documents } = body as { meta?: unknown; documents?: unknown };
  const isEnd =
    typeof meta === "object" && meta !== null
      ? (meta as { is_end?: unknown }).is_end !== false
      : true;
  const places: KakaoPlace[] = [];
  if (!Array.isArray(documents)) return { places, isEnd };
  for (const item of documents) {
    if (typeof item !== "object" || item === null) continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id : "";
    const name = text(r.place_name);
    const lat = degrees(r.y, 33, 39);
    const lng = degrees(r.x, 124, 132);
    if (!KAKAO_PLACE_ID_PATTERN.test(id) || !name) continue;
    if (lat === null || lng === null) continue;
    places.push({
      kakaoPlaceId: id,
      name,
      address: text(r.road_address_name) || text(r.address_name),
      category: kakaoCategory(text(r.category_group_code)),
      lat,
      lng,
    });
  }
  return { places, isEnd };
}

// 공백을 다듬고 1~100자(코드 포인트)면 그 값.
export function normalizeKakaoQuery(raw: string): string | null {
  const q = raw.trim();
  const len = [...q].length;
  return len >= 1 && len <= KAKAO_QUERY_MAX ? q : null;
}

export type KakaoPick = { kakaoPlaceId: string; query: string; page: number };

// 고른 장소(id)와 그 장소가 나온 검색(검색어·쪽). 서버가 같은 검색을 다시 불러 id 를 확인한다.
export function parseKakaoPick(raw: {
  kakaoPlaceId: string;
  kakaoQuery: string;
  kakaoPage: string;
}): KakaoPick | null {
  if (!KAKAO_PLACE_ID_PATTERN.test(raw.kakaoPlaceId)) return null;
  const query = normalizeKakaoQuery(raw.kakaoQuery);
  if (query === null) return null;
  if (!/^\d{1,2}$/.test(raw.kakaoPage)) return null;
  const page = Number(raw.kakaoPage);
  if (page < 1 || page > KAKAO_PAGE_MAX) return null;
  return { kakaoPlaceId: raw.kakaoPlaceId, query, page };
}

export function pickFromResults(
  places: KakaoPlace[],
  kakaoPlaceId: string,
): KakaoPlace | null {
  return places.find((p) => p.kakaoPlaceId === kakaoPlaceId) ?? null;
}

// Task 4 에서 실제 응답의 place_url 과 같은 형식인지 확인한다.
export function kakaoPlaceUrl(kakaoPlaceId: string): string {
  return `https://place.map.kakao.com/${kakaoPlaceId}`;
}

export type KakaoPoint = { label: string; lat: number; lng: number };

function point(p: KakaoPoint): string {
  return `${encodeURIComponent(p.label)},${p.lat},${p.lng}`;
}

// 카카오맵 링크(공식 문서 landingURL). 출발이 없으면 도착 장소 하나만 보여 주는 길찾기 링크.
export function kakaoRouteUrl(from: KakaoPoint | null, to: KakaoPoint): string {
  return from
    ? `https://map.kakao.com/link/by/traffic/${point(from)}/${point(to)}`
    : `https://map.kakao.com/link/to/${point(to)}`;
}

// 글자만 적은 장소(카카오 장소를 고르지 않음)의 카카오맵 검색 링크(#287). 카카오 지도 URL 문서의 link/search/<검색어> 형식.
export function kakaoSearchUrl(text: string): string {
  return `https://map.kakao.com/link/search/${encodeURIComponent(text)}`;
}
