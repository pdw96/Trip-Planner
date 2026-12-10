"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  countPlaces,
  createPlace,
  deletePlace,
  MAX_PLACES_PER_TRIP,
  updatePlace,
} from "@/db/queries/places";
import { setTripBase } from "@/db/queries/trip-bases";
import { getTrip } from "@/db/queries/trips";
import { fetchPlaceCoords, fetchRegionIds } from "@/lib/google-maps-server";
import { isUuid } from "@/lib/ids";
import {
  type PlaceFields,
  type PlaceFormState,
  parsePlaceEdit,
  parsePlaceInput,
} from "@/lib/place-input";
import type { RegionIds } from "@/lib/region-ids";
import { isValidPick, regionOptions } from "@/lib/region-lookup";
import { getCurrentUser } from "@/lib/session";
import { isValidIsoDate } from "@/lib/trip-input";
import {
  PLACE_DUPLICATE,
  PLACE_LIMIT,
  PLACE_NOT_FOUND,
  REGION_INVALID,
  SAVE_FAILED,
} from "./messages";

// tripId·placeId·date 는 bind 나 인자로 오지만 클라이언트가 바꿀 수 있는 값이다.
// 쿼리의 uuid 검사와 여행 접근 조건(userId 범위), 장소·여행을 함께 묶는 조건, 날짜 검사가 막는다.
// 좌표는 클라이언트에게서 받지 않고, 서버가 검증한 Google 장소 id 로 Google 에서 받는다.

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

// 장소 고치기의 지역 칸(#133). 칸을 펼쳤을 때만 regionPlaceId 가 온다(접힌 동안은 보내지 않음 → undefined, 지역 그대로).
// 빈 시군은 null. 표에 있는지·위 지역이 맞는지는 isValidPick 이 본다.
function readRegionPick(formData: FormData): RegionIds | undefined {
  if (!formData.has("regionPlaceId")) return undefined;
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" && value !== "" ? value : null;
  };
  return {
    countryPlaceId: field("countryPlaceId"),
    regionPlaceId: field("regionPlaceId"),
    cityPlaceId: field("cityPlaceId"),
  };
}

// [이 지역이 맞아요](#109): 사용자가 본 지역 ID. 나라·도가 표에 있고 짝이 맞을 때만(아니면 확인하지 않는다).
// 시군은 검사하지 않는다(표에 없는 광역시의 시 ID 등은 화면·네이버 검색어에 쓰이지 않는다). 서버는 DB 가 아직 세 값 그대로일 때만
// 출처를 'user' 로 바꾼다(updatePlace).
function readRegionConfirm(formData: FormData): RegionIds | null {
  if (formData.get("regionConfirm") !== "1") return null;
  const field = (name: string) => {
    const value = formData.get(`confirm.${name}`);
    return typeof value === "string" && value !== "" ? value : null;
  };
  const ids = {
    countryPlaceId: field("countryPlaceId"),
    regionPlaceId: field("regionPlaceId"),
    cityPlaceId: field("cityPlaceId"),
  };
  return ids.regionPlaceId !== null &&
    isValidPick({ ...ids, cityPlaceId: null })
    ? ids
    : null;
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
  const parsed = parsePlaceInput(values);
  if (!parsed.ok) {
    return {
      values,
      errors: parsed.errors,
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  const failed = (formError: string): PlaceFormState => ({
    values,
    errors: {},
    formError,
    savedAt: prev.savedAt,
  });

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

  const coords = await fetchPlaceCoords(parsed.value.googlePlaceId);
  if (!coords.ok) {
    return failed(coords.notFound ? PLACE_NOT_FOUND : SAVE_FAILED);
  }

  // 지역 Place ID(#133). 못 받아도 장소는 넣는다(지도 칸 로더가 나중에 다시 묻는다).
  const point = { lat: coords.lat, lng: coords.lng };
  const region = await fetchRegionIds(point);

  let created: Awaited<ReturnType<typeof createPlace>>;
  try {
    created = await createPlace(user.id, trip.id, parsed.value, point, region);
  } catch {
    return failed(SAVE_FAILED);
  }
  if (!created.ok) {
    if (created.reason === "duplicate") return failed(PLACE_DUPLICATE);
    notFound();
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

  const region = readRegionPick(formData);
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
    updated = await updatePlace(user.id, tripId, placeId, {
      ...parsed.value,
      region: region ?? null,
      confirmRegion: region === undefined ? readRegionConfirm(formData) : null,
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

  if (!(await deletePlace(user.id, tripId, placeId))) notFound();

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
