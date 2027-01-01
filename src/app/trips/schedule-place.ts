import "server-only";

import { notFound } from "next/navigation";
import {
  countPlaces,
  findPlaceIdByGoogleId,
  findPlaceIdByKakaoId,
  MAX_PLACES_PER_TRIP,
} from "@/db/queries/places";
import type { BonePlace } from "@/db/queries/schedule-items";
import type { ScheduleItem } from "@/db/schema";
import { allowExternalCall } from "@/lib/external-call-limit";
import { fetchPlaceCoords, fetchRegionIds } from "@/lib/google-maps-server";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { type KakaoPlace, pickFromResults } from "@/lib/kakao-local";
import { searchKakaoKeyword } from "@/lib/kakao-local-server";
import type { FetchedRegion } from "@/lib/region-ids";
import type {
  GooglePlacePick,
  KakaoSchedulePick,
  ScheduleFields,
  ScheduleInput,
} from "@/lib/schedule-input";
import { isTripKind, placeProvider, placeSourceFit } from "@/lib/trip-kind";
import { PLACE_LIMIT, PLACE_NOT_FOUND, SAVE_FAILED } from "./messages";

// 고른 Google·카카오 장소 값을 비운다(장소를 다시 고르게 할 때).
export function withoutPicked(values: ScheduleFields): ScheduleFields {
  return {
    ...values,
    googlePlaceId: "",
    googleLabel: "",
    googleCategory: "",
    kakaoPlaceId: "",
    kakaoQuery: "",
    kakaoPage: "",
    kakaoLabel: "",
    kakaoCategory: "",
  };
}

// 보낸 장소의 공급자가 이 여행과 맞는지(#287). 맞지 않으면(낡은 화면·꾸민 요청) 장소 칸 오류 문구, 맞으면 null.
// 카카오가 꺼졌으면(처리방침 표지 전) 카카오 장소 넣기는 없는 것과 같다(createPlaceAction 과 같이 찾을 수 없음).
// 국내 여행에 Google 장소가 오면 Google 을 부르기 전에 거절한다(국내 여행은 Google 을 부르지 않는다).
export function placeSourceError(
  kind: string | null,
  input: ScheduleInput,
): string | null {
  const provider = placeProvider(isTripKind(kind) ? kind : null);
  const fit = placeSourceFit(
    provider,
    input.kakao !== null,
    input.google !== null,
  );
  if (fit === "mismatch") return PLACE_NOT_FOUND;
  if (input.kakao !== null && !kakaoMapsEnabled()) notFound();
  return null;
}

type GoogleResolution =
  | { kind: "existing"; placeId: string }
  | {
      kind: "new";
      coords: { lat: number; lng: number };
      region: FetchedRegion;
    }
  | { kind: "error"; message: string };

// 같은 Google 장소가 이 여행에 이미 있으면 그 장소로(Google 을 부르지 않음).
// 없으면 장소 수 상한을 먼저 확인하고(호출 비용 상한, place-actions 와 같은 이유) 서버 키로 좌표와 지역 Place ID(#133)를 받는다.
// 지역은 못 받아도 계속한다(지도 칸 로더가 나중에 다시 묻는다). 양식이 보여 준 지역을 사람이 보고 넣었으면(pickedRegion, #247)
// Google 에 지역을 묻지 않고 그것을 쓴다.
// 호출하는 쪽이 여행(·일정) 접근을 이미 확인했다.
async function resolveGooglePlace(
  userId: string,
  tripId: string,
  googlePlaceId: string,
  pickedRegion: FetchedRegion | null,
): Promise<GoogleResolution> {
  try {
    const existing = await findPlaceIdByGoogleId(userId, tripId, googlePlaceId);
    if (existing) return { kind: "existing", placeId: existing };
    if ((await countPlaces(userId, tripId)) >= MAX_PLACES_PER_TRIP) {
      return { kind: "error", message: PLACE_LIMIT };
    }
  } catch {
    return { kind: "error", message: SAVE_FAILED };
  }
  // 회원별 횟수(#332). 넘으면 Google 을 부르지 않는다.
  if (!(await allowExternalCall("search", userId))) {
    return { kind: "error", message: SAVE_FAILED };
  }
  const coords = await fetchPlaceCoords(googlePlaceId);
  if (!coords.ok) {
    return {
      kind: "error",
      message: coords.notFound ? PLACE_NOT_FOUND : SAVE_FAILED,
    };
  }
  const point = { lat: coords.lat, lng: coords.lng };
  return {
    kind: "new",
    coords: point,
    region: pickedRegion ?? (await fetchRegionIds(point)),
  };
}

type KakaoResolution =
  | { kind: "existing"; placeId: string }
  | {
      kind: "new-kakao";
      coords: { lat: number; lng: number };
      kakaoPlaceId: string;
      kakaoName: string;
    }
  | { kind: "error"; message: string };

// 고른 카카오 장소를 같은 검색으로 다시 찾는다. 그 id 가 결과에 없으면(검색어를 고쳤거나 결과가 바뀜) 다른 장소를 쓰지 않고
// "장소를 찾지 못했어요". 좌표·이름은 이 결과의 값만 쓴다(양식이 보낸 값은 쓰지 않는다).
async function refindKakaoPlace(
  userId: string,
  pick: KakaoSchedulePick,
): Promise<{ ok: true; place: KakaoPlace } | { ok: false; message: string }> {
  // 회원별 횟수(#332). 넘으면 카카오를 부르지 않는다.
  if (!(await allowExternalCall("search", userId))) {
    return { ok: false, message: SAVE_FAILED };
  }
  const search = await searchKakaoKeyword(pick.query, pick.page);
  if (!search.ok) return { ok: false, message: SAVE_FAILED };
  const found = pickFromResults(search.places, pick.kakaoPlaceId);
  if (!found) return { ok: false, message: PLACE_NOT_FOUND };
  return { ok: true, place: found };
}

// resolveGooglePlace 의 카카오판(#287). 같은 카카오 장소가 이 여행에 이미 있으면 그 장소로(카카오를 부르지 않음).
// 없으면 장소 수 상한을 먼저 확인하고 같은 검색을 다시 불러 좌표·카카오 이름을 받는다. 지역은 채우지 않는다(③).
// 호출하는 쪽이 여행(·일정) 접근과 공급자(placeSourceError)를 이미 확인했다.
async function resolveKakaoPlace(
  userId: string,
  tripId: string,
  pick: KakaoSchedulePick,
): Promise<KakaoResolution> {
  try {
    const existing = await findPlaceIdByKakaoId(
      userId,
      tripId,
      pick.kakaoPlaceId,
    );
    if (existing) return { kind: "existing", placeId: existing };
    if ((await countPlaces(userId, tripId)) >= MAX_PLACES_PER_TRIP) {
      return { kind: "error", message: PLACE_LIMIT };
    }
  } catch {
    return { kind: "error", message: SAVE_FAILED };
  }
  const found = await refindKakaoPlace(userId, pick);
  if (!found.ok) return { kind: "error", message: found.message };
  return {
    kind: "new-kakao",
    coords: { lat: found.place.lat, lng: found.place.lng },
    kakaoPlaceId: found.place.kakaoPlaceId,
    kakaoName: found.place.name,
  };
}

type BonePlaceResolution =
  | {
      kind: "ok";
      place: BonePlace | null | "keep";
      copyFromPlaceId: string | null;
    }
  | { kind: "error"; message: string };

// 잔뼈의 장소(#104 §5.7). 잔뼈는 '가 볼 곳'(places)에 넣지 않고 값을 잔뼈 칸에 적는다(기록 여행에서도 됨).
// - 이 여행 장소를 고름(placeId) 또는 같은 Google(카카오) 장소가 이 여행에 있음 → 그 장소 값 복사(Google·카카오를 부르지 않음).
// - 새 Google 장소 → 좌표만 받는다(지역 Place ID 는 채우지 않음, 장소 수 상한 없음: places 에 넣지 않으므로).
// - 새 카카오 장소(#287) → 같은 검색을 다시 불러 그 결과의 좌표만 받는다(카카오 이름은 잔뼈에 두지 않는다).
// - 고치기에서 지금 잔뼈 장소와 같은 Google(카카오) 장소이거나, 장소가 있는 잔뼈의 이름표 글자를 그대로 보냄 → 그대로("keep").
//   (지금 양식은 잔뼈의 Google 장소를 글자 칸에 이름표로 채워 보낸다. 제목만 고쳐도 좌표가 지워지지 않게.)
// - 그 밖 → Google 장소 없음(적은 글자만).
// 호출하는 쪽이 여행(·일정) 접근을 이미 확인했다.
export async function resolveBonePlace(
  userId: string,
  tripId: string,
  input: ScheduleInput,
  current: Pick<
    ScheduleItem,
    "place" | "placeGoogleId" | "placeKakaoId"
  > | null,
): Promise<BonePlaceResolution> {
  const { google, kakao } = input;
  if (kakao) {
    if (current && current.placeKakaoId === kakao.kakaoPlaceId) {
      return { kind: "ok", place: "keep", copyFromPlaceId: null };
    }
    let existing: string | null;
    try {
      existing = await findPlaceIdByKakaoId(userId, tripId, kakao.kakaoPlaceId);
    } catch {
      return { kind: "error", message: SAVE_FAILED };
    }
    if (existing) {
      return { kind: "ok", place: null, copyFromPlaceId: existing };
    }
    const found = await refindKakaoPlace(userId, kakao);
    if (!found.ok) return { kind: "error", message: found.message };
    return {
      kind: "ok",
      place: {
        googlePlaceId: null,
        kakaoPlaceId: found.place.kakaoPlaceId,
        label: kakao.label,
        lat: found.place.lat,
        lng: found.place.lng,
        fetchedAt: new Date(),
      },
      copyFromPlaceId: null,
    };
  }
  if (google) {
    if (current && current.placeGoogleId === google.googlePlaceId) {
      return { kind: "ok", place: "keep", copyFromPlaceId: null };
    }
    let existing: string | null;
    try {
      existing = await findPlaceIdByGoogleId(
        userId,
        tripId,
        google.googlePlaceId,
      );
    } catch {
      return { kind: "error", message: SAVE_FAILED };
    }
    if (existing) {
      return { kind: "ok", place: null, copyFromPlaceId: existing };
    }
    if (!(await allowExternalCall("search", userId))) {
      return { kind: "error", message: SAVE_FAILED };
    }
    const coords = await fetchPlaceCoords(google.googlePlaceId);
    if (!coords.ok) {
      return {
        kind: "error",
        message: coords.notFound ? PLACE_NOT_FOUND : SAVE_FAILED,
      };
    }
    return {
      kind: "ok",
      place: {
        googlePlaceId: google.googlePlaceId,
        kakaoPlaceId: null,
        label: google.label,
        lat: coords.lat,
        lng: coords.lng,
        fetchedAt: new Date(),
      },
      copyFromPlaceId: null,
    };
  }
  if (input.placeId !== null) {
    return { kind: "ok", place: null, copyFromPlaceId: input.placeId };
  }
  if (
    current &&
    (current.placeGoogleId !== null || current.placeKakaoId !== null) &&
    input.place !== null &&
    input.place === current.place
  ) {
    return { kind: "ok", place: "keep", copyFromPlaceId: null };
  }
  return { kind: "ok", place: null, copyFromPlaceId: null };
}

// 쓰기 결과. placeLinked: 장소를 이으려 했는가(0행일 때 "장소를 다시 골라 주세요"로 돌려줄지 정한다).
type WriteOutcome =
  | { kind: "written" }
  | { kind: "missed"; placeLinked: boolean }
  | { kind: "error"; message: string };

// Google·카카오 장소가 있으면 기존 장소 경로 또는 장소+일정 한 문 쓰기로, 없으면 지금 쓰기로.
// 공급자가 여행과 맞는지는 부르는 쪽이 이미 확인했다(placeSourceError).
export async function writeWithPlace(
  userId: string,
  tripId: string,
  isRecord: boolean,
  input: ScheduleInput,
  write: (input: ScheduleInput) => Promise<boolean>,
  writeWithNewPlace: (
    input: ScheduleInput & { google: GooglePlacePick },
    coords: { lat: number; lng: number },
    region: FetchedRegion,
  ) => Promise<boolean>,
  writeWithNewKakaoPlace: (
    input: ScheduleInput & { kakao: KakaoSchedulePick },
    kakao: { kakaoPlaceId: string; kakaoName: string },
    coords: { lat: number; lng: number },
  ) => Promise<boolean>,
  pickedRegion: FetchedRegion | null,
): Promise<WriteOutcome> {
  const { google, kakao } = input;
  // 떼어 낸 기록(#103)에는 새 장소를 만들지 않는다. Google·카카오를 부르기 전에 막고 "장소를 다시 골라 주세요"로 돌려준다.
  if ((google || kakao) && isRecord) {
    return { kind: "missed", placeLinked: true };
  }
  let resolution: GoogleResolution | KakaoResolution | null = null;
  if (kakao) {
    resolution = await resolveKakaoPlace(userId, tripId, kakao);
  } else if (google) {
    resolution = await resolveGooglePlace(
      userId,
      tripId,
      google.googlePlaceId,
      pickedRegion,
    );
  }
  if (resolution?.kind === "error") return resolution;
  let written: boolean;
  try {
    if (resolution?.kind === "existing") {
      written = await write({
        ...input,
        google: null,
        kakao: null,
        placeId: resolution.placeId,
      });
    } else if (kakao && resolution?.kind === "new-kakao") {
      written = await writeWithNewKakaoPlace(
        { ...input, kakao },
        {
          kakaoPlaceId: resolution.kakaoPlaceId,
          kakaoName: resolution.kakaoName,
        },
        resolution.coords,
      );
    } else if (google && resolution?.kind === "new") {
      written = await writeWithNewPlace(
        { ...input, google },
        resolution.coords,
        resolution.region,
      );
    } else {
      written = await write(input);
    }
  } catch {
    return { kind: "error", message: SAVE_FAILED };
  }
  if (written) return { kind: "written" };
  return {
    kind: "missed",
    placeLinked: google !== null || kakao !== null || input.placeId !== null,
  };
}
