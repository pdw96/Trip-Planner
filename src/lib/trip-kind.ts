// 여행 종류(국내/해외)와 장소 공급자. 종류 하나로 화면·Action 이 Google 과 카카오로 갈린다.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export const TRIP_KINDS = ["domestic", "overseas"] as const;
export type TripKind = (typeof TRIP_KINDS)[number];

export function isTripKind(v: unknown): v is TripKind {
  return typeof v === "string" && (TRIP_KINDS as readonly string[]).includes(v);
}

export type PlaceProvider = "google" | "kakao";

// 국내 여행만 카카오. 해외·종류 없는 기존 여행은 Google 그대로.
export function placeProvider(kind: TripKind | null): PlaceProvider {
  return kind === "domestic" ? "kakao" : "google";
}

// 보낸 장소의 공급자가 이 여행의 공급자와 맞는지(#287). 낡은 화면·꾸민 요청이 국내 여행에 Google 장소를,
// 해외·기존 여행에 카카오 장소를 보내면 "mismatch". 카카오 장소가 함께 오면 카카오 장소로 판단한다.
// 고른 장소가 없으면(직접 적은 장소·"가 볼 곳" 장소) "ok". 카카오 켜짐 확인은 부르는 Action 이 한다.
export function placeSourceFit(
  provider: PlaceProvider,
  hasKakaoPick: boolean,
  hasGooglePick: boolean,
): "ok" | "mismatch" {
  if (hasKakaoPick) return provider === "kakao" ? "ok" : "mismatch";
  if (hasGooglePick && provider === "kakao") return "mismatch";
  return "ok";
}

// 장소 검색칸을 보일지(#287). 카카오(국내 여행)는 카카오 기능이 켜졌을 때만(꺼지면 검색 Route Handler·넣기 Action 이
// 404 라 검색칸을 두지 않는다. 장소·일정·카카오맵 링크는 그대로 보인다), Google 은 브라우저 키가 있을 때(#35).
export function placeSearchAvailable(
  provider: PlaceProvider,
  o: { kakaoSearch: boolean; googleKey: boolean },
): boolean {
  return provider === "kakao" ? o.kakaoSearch : o.googleKey;
}

// 네이버 링크는 종류 없는 기존 여행에만 붙는다(국내는 카카오, 해외는 붙이지 않는다).
export function showsNaverLinks(kind: TripKind | null): boolean {
  return kind === null;
}

export const TRIP_KIND_LABELS: Record<TripKind, string> = {
  domestic: "국내 여행",
  overseas: "해외 여행",
};

// 카카오 기능 켜짐. 프로덕션은 처리방침 표지만 보고, 그 밖은 KAKAO_MAPS_DEV=1 일 때도 켠다.
export function kakaoMapsEnabledFor(o: {
  vercelEnv: string | undefined;
  devFlag: string | undefined;
  policyActive: boolean;
}): boolean {
  if (o.vercelEnv === "production") return o.policyActive;
  return o.policyActive || o.devFlag === "1";
}
