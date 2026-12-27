"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  confirmPlaceRegions,
  countPlaces,
  createKakaoPlace,
  createPlace,
  deletePlace,
  findPlaceIdByGoogleId,
  listPlaces,
  MAX_PLACES_PER_TRIP,
  updatePlace,
} from "@/db/queries/places";
import { setTripBase } from "@/db/queries/trip-bases";
import { getTrip } from "@/db/queries/trips";
import { allowExternalCall } from "@/lib/external-call-limit";
import { readBase, untouched } from "@/lib/form-base";
import { fetchPlaceCoords, fetchRegionIds } from "@/lib/google-maps-server";
import { isUuid } from "@/lib/ids";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import {
  type KakaoPick,
  parseKakaoPick,
  pickFromResults,
} from "@/lib/kakao-local";
import { searchKakaoKeyword } from "@/lib/kakao-local-server";
import {
  GOOGLE_PLACE_ID_PATTERN,
  type PlaceFields,
  type PlaceFormState,
  type PlaceInput,
  parsePlaceEdit,
  parsePlaceInput,
} from "@/lib/place-input";
import { parseSeenRegions } from "@/lib/region-confirm";
import type { RegionIds } from "@/lib/region-ids";
import {
  isValidPick,
  placeNaverHint,
  placeRegionLabel,
  regionOptions,
} from "@/lib/region-lookup";
import { newPlaceRegionPick, readRegionPick } from "@/lib/region-pick";
import { getCurrentUser } from "@/lib/session";
import { isValidIsoDate } from "@/lib/trip-input";
import { isTripKind, placeProvider, placeSourceFit } from "@/lib/trip-kind";
import {
  PLACE_DUPLICATE,
  PLACE_LIMIT,
  PLACE_NOT_FOUND,
  REGION_CHANGED,
  REGION_INVALID,
  SAVE_FAILED,
} from "./messages";

// tripId·placeId·date 는 bind 나 인자로 오지만 클라이언트가 바꿀 수 있는 값이다.
// 쿼리의 uuid 검사와 여행 접근 조건(userId 범위), 장소·여행을 함께 묶는 조건, 날짜 검사가 막는다.
// 좌표는 클라이언트에게서 받지 않고, 서버가 검증한 Google 장소 id 로 Google 에서 받는다.
// 국내 여행(#287)은 카카오 장소만 받는다: 고른 장소 id 와 그 장소가 나온 검색(검색어·쪽)을 받아 서버가 같은 검색을 다시 불러
// 그 id 가 결과에 있을 때만 그 결과의 좌표·이름을 쓴다(카카오에는 id 로 한 곳을 다시 묻는 API 가 없다).

// "use server" 파일은 상수를 내보낼 수 없으므로 안에서만 쓴다.
const EMPTY_PLACE_FIELDS: PlaceFields = {
  googlePlaceId: "",
  label: "",
  category: "",
  memo: "",
};

// FormData 를 통째로 넘기지 않고 필요한 필드만 문자열로 꺼낸다.
function readPlaceFields(formData: FormData): PlaceFields {
  const field = (name: keyof PlaceFields) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    googlePlaceId: field("googlePlaceId"),
    label: field("label"),
    category: field("category"),
    memo: field("memo"),
  };
}

// 국내 여행의 카카오 장소 고르기(#287). 양식이 보내는 값만 문자열로 꺼낸다.
function readKakaoFields(formData: FormData): {
  kakaoPlaceId: string;
  kakaoQuery: string;
  kakaoPage: string;
} {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    kakaoPlaceId: field("kakaoPlaceId"),
    kakaoQuery: field("kakaoQuery"),
    kakaoPage: field("kakaoPage"),
  };
}

function tripPath(tripId: string): string {
  return `/trips/${tripId}`;
}

export async function createPlaceAction(
  tripId: string,
  prev: PlaceFormState,
  formData: FormData,
): Promise<PlaceFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readPlaceFields(formData);
  const failed = (formError: string): PlaceFormState => ({
    values,
    errors: {},
    formError,
    savedAt: prev.savedAt,
  });
  // 넣은 뒤 응답만 끊겨 다시 누르면 여기로 온다(#337). 화면의 목록에는 아직 없으니 새로 고친다.
  const duplicate = (): PlaceFormState => {
    revalidatePath(tripPath(tripId));
    return failed(PLACE_DUPLICATE);
  };

  // 쿼리 전에 양식이 보낸 모양대로 칸을 검사한다. 카카오 id 가 있으면 카카오 양식(#287), 아니면 Google 양식.
  // 어느 양식이 이 여행에 맞는지는 여행 종류를 읽은 뒤 본다(아래 provider).
  const kakaoFields = readKakaoFields(formData);
  let input:
    | {
        source: "google";
        place: PlaceInput;
        region: Extract<ReturnType<typeof newPlaceRegionPick>, { ok: true }>;
      }
    | {
        source: "kakao";
        pick: KakaoPick;
        place: Omit<PlaceInput, "googlePlaceId">;
      };
  if (kakaoFields.kakaoPlaceId !== "") {
    const edit = parsePlaceEdit(values);
    const pick = parseKakaoPick(kakaoFields);
    // 카카오 양식에 Google id 가 함께 오면(꾸민 요청) 받지 않는다.
    const pickOk = pick !== null && values.googlePlaceId === "";
    if (!edit.ok || !pickOk) {
      return {
        values,
        errors: edit.ok ? {} : edit.errors,
        formError: pickOk ? null : PLACE_NOT_FOUND,
        savedAt: prev.savedAt,
      };
    }
    input = { source: "kakao", pick, place: edit.value };
  } else {
    const parsed = parsePlaceInput(values);
    // 넣기 전에 보인 지역(#247). 다른 칸과 함께 쿼리 전에 검사한다.
    const regionPick = newPlaceRegionPick(formData);
    if (!parsed.ok || !regionPick.ok) {
      return {
        values,
        errors: {
          ...(parsed.ok ? {} : parsed.errors),
          ...(regionPick.ok ? {} : { region: REGION_INVALID }),
        },
        formError: null,
        savedAt: prev.savedAt,
      };
    }
    input = { source: "google", place: parsed.value, region: regionPick };
  }

  // 남의 여행에 대해 Google 을 부르지 않도록 여행 접근을 먼저 확인한다.
  const trip = await getTrip(user.id, tripId);
  if (!trip) notFound();
  // 떼어 낸 기록(#103)과 보기만(#104)은 새 장소를 만들지 않는다(기록은 canEdit 도 false). 접근할 수 없는 여행과
  // 같게 찾을 수 없음으로 돌려, Google 을 부르기 전에 막는다.
  if (!trip.canEdit) notFound();

  // 장소 수 상한도 Google 을 부르기 전에 확인한다(호출 비용 상한). 동시에 넣으면 몇 개 넘을 수 있지만
  // 목적은 끝없는 호출을 막는 것이라 그 정도는 받아들인다.
  let placeCount: number;
  try {
    placeCount = await countPlaces(user.id, trip.id);
  } catch {
    return failed(SAVE_FAILED);
  }
  if (placeCount >= MAX_PLACES_PER_TRIP) return failed(PLACE_LIMIT);

  // 여행 종류로 장소 공급자를 가른다(#287). 국내 여행은 카카오만, 해외·기존 여행은 Google 만 받는다.
  const provider = placeProvider(isTripKind(trip.kind) ? trip.kind : null);
  // 카카오가 꺼졌으면(처리방침 표지 전) 국내 여행 장소 넣기는 없는 것과 같다. Google 은 부르지 않는다.
  if (provider === "kakao" && !kakaoMapsEnabled()) notFound();
  // 여행과 맞지 않는 공급자의 장소(국내 여행에 Google, 해외·기존 여행에 카카오: 낡은 화면·꾸민 요청)는 받지 않는다.
  // 이 검사를 지나면 input.source 가 곧 provider 다.
  if (
    placeSourceFit(
      provider,
      input.source === "kakao",
      input.source === "google",
    ) === "mismatch"
  ) {
    return failed(PLACE_NOT_FOUND);
  }
  // 여기부터 카카오나 Google 을 부른다. 회원별 횟수(#332)를 넘으면 부르지 않는다.
  if (!(await allowExternalCall("search", user.id))) return failed(SAVE_FAILED);
  if (input.source === "kakao") {
    // 같은 검색을 다시 불러 고른 id 가 그 결과에 있을 때만 그 좌표·이름을 쓴다. 없으면 다른 장소를 저장하지 않는다.
    const search = await searchKakaoKeyword(input.pick.query, input.pick.page);
    if (!search.ok) return failed(SAVE_FAILED);
    const found = pickFromResults(search.places, input.pick.kakaoPlaceId);
    if (!found) return failed(PLACE_NOT_FOUND);

    let created: Awaited<ReturnType<typeof createKakaoPlace>>;
    try {
      created = await createKakaoPlace(
        user.id,
        trip.id,
        input.place,
        { kakaoPlaceId: found.kakaoPlaceId, kakaoName: found.name },
        { lat: found.lat, lng: found.lng },
      );
    } catch {
      return failed(SAVE_FAILED);
    }
    if (!created.ok) {
      if (created.reason === "duplicate") return duplicate();
      notFound();
    }
  } else {
    const coords = await fetchPlaceCoords(input.place.googlePlaceId);
    if (!coords.ok) {
      return failed(coords.notFound ? PLACE_NOT_FOUND : SAVE_FAILED);
    }

    // 지역 Place ID(#133). 양식이 보여 준 지역을 사람이 보고 넣었으면 그것을(#247), 아니면 Google 에 묻는다.
    // 못 받아도 장소는 넣는다(지도 칸 로더가 나중에 다시 묻는다).
    const point = { lat: coords.lat, lng: coords.lng };
    const region = input.region.region ?? (await fetchRegionIds(point));

    let created: Awaited<ReturnType<typeof createPlace>>;
    try {
      created = await createPlace(user.id, trip.id, input.place, point, region);
    } catch {
      return failed(SAVE_FAILED);
    }
    if (!created.ok) {
      if (created.reason === "duplicate") return duplicate();
      notFound();
    }
  }

  revalidatePath(tripPath(tripId));
  return {
    values: EMPTY_PLACE_FIELDS,
    errors: {},
    formError: null,
    savedAt: Date.now(),
  };
}

export async function updatePlaceAction(
  tripId: string,
  placeId: string,
  prev: PlaceFormState,
  formData: FormData,
): Promise<PlaceFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // Google 장소 id 는 고치지 않는다(읽은 값은 폼 상태로 되돌려 줄 뿐 쓰지 않는다).
  const values = readPlaceFields(formData);
  const parsed = parsePlaceEdit(values);
  if (!parsed.ok) {
    return {
      values,
      errors: parsed.errors,
      formError: null,
      savedAt: prev.savedAt,
    };
  }

  let region = readRegionPick(formData);
  if (region !== undefined) {
    // 국내 여행(#287)은 지역 칸이 없다(지역은 ③ 에서 카카오로 정한다). 낡은 화면·꾸민 요청이 보낸 지역은 검사하지도
    // 쓰지도 않는다. 지역을 보낸 때만 여행을 읽는다(고칠 권한은 아래 updatePlace 가 같은 문에서 본다).
    let trip: Awaited<ReturnType<typeof getTrip>>;
    try {
      trip = await getTrip(user.id, tripId);
    } catch {
      return {
        values,
        errors: {},
        formError: SAVE_FAILED,
        savedAt: prev.savedAt,
      };
    }
    if (!trip) notFound();
    if (placeProvider(isTripKind(trip.kind) ? trip.kind : null) === "kakao") {
      region = undefined;
    }
  }
  if (region !== undefined && !isValidPick(region)) {
    return {
      values,
      errors: { region: REGION_INVALID },
      formError: null,
      savedAt: prev.savedAt,
    };
  }

  let updated: boolean;
  try {
    // 손대지 않은 칸은 쓰지 않는다(#347, form-base.ts): 화면을 켜 둔 사이 다른 사람이 고친 값을 덮지 않는다.
    const base = readBase(formData, ["label", "category", "memo"]);
    const { label, category, memo } = parsed.value;
    updated = await updatePlace(user.id, tripId, placeId, {
      label: untouched(base, values, "label") ? undefined : label,
      category: untouched(base, values, "category") ? undefined : category,
      memo: untouched(base, values, "memo") ? undefined : memo,
      region: region ?? null,
    });
  } catch {
    return {
      values,
      errors: {},
      formError: SAVE_FAILED,
      savedAt: prev.savedAt,
    };
  }
  if (!updated) notFound();

  revalidatePath(tripPath(tripId));
  return { values, errors: {}, formError: null, savedAt: Date.now() };
}

// 새 장소를 넣기 전에 보여 줄 지역(#247, 사용자 결정 2026-12-10 "넣기 전 지역 칸에 미리 보이기").
// 사람이 이 지역을 보고 넣으면 출처 'user' 로 저장돼, 여행 화면의 "장소 지역이 맞나요?" 줄에 다시 나오지 않는다.
// 네이버 검색어에 붙일 수 있는(표에 있는 한국 지역) 장소만 돌려주고, 그 밖(해외·실패)은 null — 양식은 지역 칸 없이 지금처럼.
// Google 을 부르므로 넣기와 같은 조건(고칠 수 있는 여행, 장소 수 상한)을 먼저 본다. 남의 여행과 실패는 똑같이 null.
export async function previewPlaceRegionAction(
  tripId: string,
  googlePlaceId: string,
): Promise<{ region: RegionIds; label: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  if (typeof tripId !== "string" || !isUuid(tripId)) return null;
  if (
    typeof googlePlaceId !== "string" ||
    !GOOGLE_PLACE_ID_PATTERN.test(googlePlaceId)
  ) {
    return null;
  }
  try {
    const trip = await getTrip(user.id, tripId);
    if (!trip?.canEdit) return null;
    // 국내 여행(#287)은 Google 을 부르지 않는다(지역은 ③ 에서 카카오로 정한다).
    if (placeProvider(isTripKind(trip.kind) ? trip.kind : null) === "kakao") {
      return null;
    }
    // 이미 있는 장소는 넣지 않고 그 장소로 이으므로 지역 칸이 필요 없다(Google 도 부르지 않는다).
    if (await findPlaceIdByGoogleId(user.id, trip.id, googlePlaceId)) {
      return null;
    }
    if ((await countPlaces(user.id, trip.id)) >= MAX_PLACES_PER_TRIP) {
      return null;
    }
  } catch {
    return null;
  }
  if (!(await allowExternalCall("search", user.id))) return null;
  const coords = await fetchPlaceCoords(googlePlaceId);
  if (!coords.ok) return null;
  const region = await fetchRegionIds({ lat: coords.lat, lng: coords.lng });
  if (!region.checked) return null;
  // 넣기가 그대로 받아들일 값만 보낸다(isValidPick). 광역시의 자치구처럼 표에 없는 시군 ID 는 빼고 도까지만 —
  // 화면 이름과 네이버 검색어도 원래 도까지라 달라지는 것이 없다. 그래도 맞지 않으면 칸 없이 지금처럼.
  const ids = isValidPick(region.ids)
    ? region.ids
    : { ...region.ids, cityPlaceId: null };
  if (!isValidPick(ids) || placeNaverHint(ids) === null) return null;
  return { region: ids, label: placeRegionLabel(ids).label };
}

// 장소 고치기의 지역 고르기 목록(#133). 표 전체를 브라우저로 보내지 않고 고른 나라의 도·시군만 돌려준다.
// DB 를 읽지 않지만 로그인한 사람만 부를 수 있다. 표에 없는 나라 ID 는 도 목록이 비어 돌아간다.
export async function loadRegionOptionsAction(
  countryPlaceId: string | null,
): Promise<ReturnType<typeof regionOptions> | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const id =
    typeof countryPlaceId === "string" && countryPlaceId.length <= 300
      ? countryPlaceId
      : null;
  return regionOptions(id);
}

export async function deletePlaceAction(
  tripId: string,
  placeId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  if (!(await deletePlace(user.id, tripId, placeId))) {
    // 여행은 볼 수 있는데 장소가 없으면 이미 지운 것으로 보고 목록만 새로 고친다(#337, 지출 #277 과 같음).
    const [trip, rows] = await Promise.all([
      getTrip(user.id, tripId),
      listPlaces(user.id, tripId),
    ]);
    if (!trip || rows.some((row) => row.id === placeId)) notFound();
  }

  revalidatePath(tripPath(tripId));
}

// 화면에서 바로 부르는 선택이라, 대상 없음과 저장 실패를 똑같이 { ok: false } 로 돌려준다
// (#12 완료 체크와 같은 이유: 반응이 같으므로 남의 여행·장소가 있는지 드러나지 않는다).
// 기준점은 "그날 밤 숙소"다(#91). placeId 가 null 이면 "이날 밤부터 숙소 없음" 행을 둔다.
// 마지막 날(당일치기의 그날 포함)은 밤이 없어 동선에 쓰이지 않으므로 받지 않는다(화면도 고르기 칸을 숨김).
export async function setTripBaseAction(
  tripId: string,
  date: string,
  placeId: string | null,
): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  if (typeof date !== "string" || !isValidIsoDate(date)) return { ok: false };
  if (placeId !== null && (typeof placeId !== "string" || !isUuid(placeId))) {
    return { ok: false };
  }

  try {
    const trip = await getTrip(user.id, tripId);
    if (!trip || date < trip.startDate || date >= trip.endDate) {
      return { ok: false };
    }
    if (!(await setTripBase(user.id, trip.id, date, placeId))) {
      return { ok: false };
    }
  } catch {
    return { ok: false };
  }

  revalidatePath(tripPath(tripId));
  return { ok: true };
}

// 자동으로 정해진 지역을 한 번에 확인(#109, 사용자 결정 2026-12-10). seen 은 화면이 보여 준 장소별 지역이다.
// 쿼리가 DB 값과 그대로 맞는 행만 바꾸므로, 클라이언트가 값을 바꿔 보내도 지역 ID 는 바뀌지 않는다.
export async function confirmTripRegionsAction(
  tripId: string,
  seen: unknown,
): Promise<{ error: string | null }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (typeof tripId !== "string" || !isUuid(tripId)) notFound();
  const parsed = parseSeenRegions(seen);
  if (!parsed) return { error: SAVE_FAILED };
  // 화면과 같은 조건: 네이버 검색어에 붙일 수 있는(표에 있는 한국 지역) 장소만.
  const shown = parsed.filter((s) => placeNaverHint(s) !== null);
  if (shown.length === 0) return { error: SAVE_FAILED };
  let changed: number;
  try {
    changed = await confirmPlaceRegions(user.id, tripId, shown);
  } catch {
    return { error: SAVE_FAILED };
  }
  revalidatePath(tripPath(tripId));
  return { error: changed === 0 ? REGION_CHANGED : null };
}
