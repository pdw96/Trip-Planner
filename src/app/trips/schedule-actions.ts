"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  actualOf,
  estimateOf,
  getScheduleBudgetRows,
  getTripBudget,
  setScheduleItemAmounts,
  type TripBudgetConfig,
} from "@/db/queries/budget";
import {
  countPlaces,
  findPlaceIdByGoogleId,
  findPlaceIdByKakaoId,
  MAX_PLACES_PER_TRIP,
} from "@/db/queries/places";
import {
  type BonePlace,
  createBoneItem,
  createScheduleItem,
  createScheduleItemWithNewKakaoPlace,
  createScheduleItemWithNewPlace,
  deleteScheduleItem,
  getScheduleItem,
  leaveScheduleItem,
  listDayOrder,
  listScheduleItems,
  MAX_SCHEDULE_ITEM_PEOPLE,
  setScheduleItemDone,
  setScheduleItemPeople,
  updateBoneItem,
  updateScheduleItem,
  updateScheduleItemWithNewKakaoPlace,
  updateScheduleItemWithNewPlace,
  withDayOrderLock,
} from "@/db/queries/schedule-items";
import { getTrip } from "@/db/queries/trips";
import type { BudgetItem, ScheduleItem } from "@/db/schema";
import type { ActualMoney, Money } from "@/lib/budget";
import {
  type AmountFields,
  hasCurrencyError,
  type ParsedAmounts,
  parseAmountFields,
  parseSide,
} from "@/lib/budget-input";
import type { Side } from "@/lib/budget-wallets";
import { allowExternalCall } from "@/lib/external-call-limit";
import {
  keepScheduleFields,
  readBase,
  SCHEDULE_BASE_NAMES,
} from "@/lib/form-base";
import { fetchPlaceCoords, fetchRegionIds } from "@/lib/google-maps-server";
import { isUuid } from "@/lib/ids";
import { kakaoMapsEnabled } from "@/lib/kakao-enabled";
import { type KakaoPlace, pickFromResults } from "@/lib/kakao-local";
import { searchKakaoKeyword } from "@/lib/kakao-local-server";
import type { FetchedRegion } from "@/lib/region-ids";
import { newPlaceRegionPick } from "@/lib/region-pick";
import {
  EMPTY_SCHEDULE_FIELDS,
  type GooglePlacePick,
  type KakaoSchedulePick,
  parseScheduleInput,
  type ScheduleFieldErrors,
  type ScheduleFields,
  type ScheduleFormState,
  type ScheduleInput,
} from "@/lib/schedule-input";
import {
  isReorderOf,
  keepsTimeOrder,
  type OrderItem,
  orderWithItem,
  settledDayOrder,
} from "@/lib/schedule-order";
import { getCurrentUser } from "@/lib/session";
import { isValidIsoDate } from "@/lib/trip-input";
import { isTripKind, placeProvider, placeSourceFit } from "@/lib/trip-kind";
import { moneyParsers, resolveActualRate } from "./budget-rate";
import {
  MONEY_SAVE_FAILED,
  PEOPLE_INVALID,
  PEOPLE_SAVE_FAILED,
  PLACE_LIMIT,
  PLACE_NOT_FOUND,
  REGION_INVALID,
  SAVE_FAILED,
} from "./messages";

// tripId·itemId·date 는 bind 로 오지만 클라이언트가 바꿀 수 있는 값이다.
// 쿼리의 uuid 검사와 여행 접근 조건(userId 범위), 입력 검증의 날짜 규칙이 막는다.
// Google 장소(#35)는 여행(·일정) 접근을 확인한 뒤에만 Google 을 부르고, 좌표는 서버가 직접 받는다.
// 국내 여행(#287)은 카카오 장소만 받는다: 고른 장소 id 와 그 장소가 나온 검색(검색어·쪽)을 받아 서버가 같은 검색을 다시 불러
// 그 id 가 결과에 있을 때만 그 결과의 좌표·카카오 이름을 쓴다(place-actions 의 createPlaceAction 과 같은 규칙).
// 여행 종류와 맞지 않는 공급자의 장소(국내 여행에 Google, 해외·기존 여행에 카카오)는 저장하지 않는다(placeSourceError).
// "누구"(#104 §5.4): 넣기는 양식의 who 로 척추(모두의 일정)·잔뼈(내 일정, 주인 = 나)를 고르고, 고치기는 지금 일정이
// 어느 쪽인지로 고른다(양식의 who 는 보지 않음). 권한은 쿼리가 item-access 규칙으로 같은 문 안에서 확인한다.

// 고른 장소가 이 여행의 장소가 아니어서(그 사이 지워짐 등) 쓰기가 걸리지 않았을 때의 문구.
const PLACE_GONE = "장소를 다시 골라 주세요.";

// FormData 를 통째로 넘기지 않고 필요한 필드만 문자열로 꺼낸다. 추가는 날짜를 bind 값으로 받는다.
function readScheduleFields(
  formData: FormData,
  date: string | null,
): ScheduleFields {
  const field = (name: keyof ScheduleFields) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return {
    // bind 값도 클라이언트가 바꿀 수 있으므로 문자열이 아니면 빈 값(→ 날짜 오류)으로 본다.
    date: date === null ? field("date") : typeof date === "string" ? date : "",
    time: field("time"),
    title: field("title"),
    place: field("place"),
    placeId: field("placeId"),
    memo: field("memo"),
    googlePlaceId: field("googlePlaceId"),
    googleLabel: field("googleLabel"),
    googleCategory: field("googleCategory"),
    kakaoPlaceId: field("kakaoPlaceId"),
    kakaoQuery: field("kakaoQuery"),
    kakaoPage: field("kakaoPage"),
    kakaoLabel: field("kakaoLabel"),
    kakaoCategory: field("kakaoCategory"),
    estimateAmount: field("estimateAmount"),
    estimateCurrency: field("estimateCurrency"),
    actualAmount: field("actualAmount"),
    actualCurrency: field("actualCurrency"),
    actualPaidOn: field("actualPaidOn"),
    actualRate: field("actualRate"),
    mineEstimateAmount: field("mineEstimateAmount"),
    mineEstimateCurrency: field("mineEstimateCurrency"),
    mineActualAmount: field("mineActualAmount"),
    mineActualCurrency: field("mineActualCurrency"),
    mineActualPaidOn: field("mineActualPaidOn"),
    mineActualRate: field("mineActualRate"),
    // 칸이 없으면 빈 값(모두). 고치기는 보지 않는다.
    who: field("who"),
  };
}

// 잔뼈의 "같이 갈 사람"(여러 값 people, 사용자 id). 양식이 그 칸을 그렸다는 표시(peopleShown=1)가 있을 때만 읽는다:
// 체크칸은 아무도 고르지 않으면 값을 보내지 않으므로, 표시 없이 읽으면 칸이 없는 양식이 사람을 모두 지운다.
// undefined = 칸 없음(바꾸지 않음), null = 틀린 값(문자열이 아님, 중복을 빼고 상한을 넘음). 여행 사람인지는 쿼리가 본다.
function readPeople(formData: FormData): string[] | null | undefined {
  if (formData.get("peopleShown") !== "1") return undefined;
  const raw = formData.getAll("people");
  if (!raw.every((value) => typeof value === "string")) return null;
  const ids = [...new Set(raw as string[])].filter((id) => id !== "");
  return ids.length > MAX_SCHEDULE_ITEM_PEOPLE ? null : ids;
}

// 잔뼈 쓰기가 성공한 뒤 같이 갈 사람을 바꾼다. 실패해도 일정은 저장됐으므로 false 로만 알린다.
async function savePeople(
  userId: string,
  tripId: string,
  itemId: string,
  people: string[] | undefined,
): Promise<boolean> {
  if (people === undefined) return true;
  try {
    return await setScheduleItemPeople(userId, tripId, itemId, people);
  } catch {
    return false;
  }
}

// 양식이 금액 칸을 그린 쪽(hidden "sides", 예 "shared,mine", #89). 모르는 글자는 버린다.
// 칸이 없으면(그 칸이 생기기 전의 낡은 양식) 모임 쪽만 그린 것으로 본다. 그린 쪽만 읽고 쓴다
// (그리지 않은 쪽을 빈 값으로 읽어 저장된 금액을 지우지 않게).
function readSides(formData: FormData): Side[] {
  const raw = formData.get("sides");
  return typeof raw === "string" ? sideList(raw) : ["shared"];
}

// 고치기 양식에서 예상 칸을 건드리지 않은 쪽(#347). 표시가 없는 양식(배포 전에 연 화면)은 보낸 예상을 쓴다.
function readEstimateKept(formData: FormData): Side[] {
  const raw = formData.get("estimateKept");
  return typeof raw === "string" ? sideList(raw) : [];
}

function sideList(raw: string): Side[] {
  const sides: Side[] = [];
  for (const token of raw.split(",")) {
    const side = parseSide(token.trim());
    if (side !== null && !sides.includes(side)) sides.push(side);
  }
  return sides;
}

// --- 예산 금액 (#14, 쪽별 #89) ---
// 예산 설정이 있는 여행에서만 일정 양식의 금액 칸을 읽는다. 일정 쓰기(이미 데이터를 바꾸는 CTE)와 한 문에 합치지 않고,
// 일정을 저장한 뒤 금액이 바뀐 쪽만 쓴다. 금액만 실패하면 일정은 남기고 알린다(설계 §5.7.2).
// 쪽(모임 / 내 돈)마다 6칸이 따로 있다. 내 돈 칸은 mine* 이름으로 오고, 오류도 mine* 키로 돌려준다.
// 서버는 두 쪽 모두 받는다(어느 쪽을 보일지는 화면이 정함). 내 돈 행의 주인은 쿼리가 userId 로 정한다.

const MINE_FIELD: Record<keyof AmountFields, keyof ScheduleFields> = {
  estimateAmount: "mineEstimateAmount",
  estimateCurrency: "mineEstimateCurrency",
  actualAmount: "mineActualAmount",
  actualCurrency: "mineActualCurrency",
  actualPaidOn: "mineActualPaidOn",
  actualRate: "mineActualRate",
};

const AMOUNT_KEYS = Object.keys(MINE_FIELD) as (keyof AmountFields)[];

// 그 쪽 칸을 AmountFields 모양으로 꺼낸다.
function amountFieldsOf(values: ScheduleFields, side: Side): AmountFields {
  const out = {} as AmountFields;
  for (const key of AMOUNT_KEYS) {
    out[key] = side === "mine" ? values[MINE_FIELD[key]] : values[key];
  }
  return out;
}

type SideAmounts = {
  side: Side;
  amounts: ParsedAmounts & { actualTouched: boolean };
  // 양식에서 예상 칸을 건드리지 않았다(#347). 보낸 예상 대신 지금 저장된 예상을 그대로 둔다.
  estimateKept: boolean;
};

type MoneyPlan = {
  settings: TripBudgetConfig;
  sides: SideAmounts[];
} | null;

type PreviousRows = Awaited<ReturnType<typeof getScheduleBudgetRows>>;

// actualShown: 쪽마다 실제 칸을 읽을지(그 칸을 실제로 그린 양식이 보낸 표시가 있을 때만).
async function parseMoney(
  userId: string,
  tripId: string,
  values: ScheduleFields,
  sides: Side[],
  opts: {
    actualShown: Record<Side, boolean>;
    defaultPaidOn: string;
    estimateKept?: Side[];
  },
): Promise<
  { ok: true; plan: MoneyPlan } | { ok: false; errors: ScheduleFieldErrors }
> {
  const settings = await getTripBudget(userId, tripId);
  if (!settings) return { ok: true, plan: null };
  const allowed = {
    currency: settings.currency,
    localCurrency: settings.localCurrency,
  };
  const errors: ScheduleFieldErrors = {};
  const parsedSides: SideAmounts[] = [];
  for (const side of sides) {
    const parsed = parseAmountFields(
      amountFieldsOf(values, side),
      allowed,
      moneyParsers,
      {
        actualShown: opts.actualShown[side],
        defaultPaidOn: opts.defaultPaidOn,
      },
    );
    if (parsed.ok) {
      parsedSides.push({
        side,
        amounts: parsed.value,
        estimateKept: opts.estimateKept?.includes(side) ?? false,
      });
      continue;
    }
    for (const key of AMOUNT_KEYS) {
      const message = parsed.errors[key];
      if (message !== undefined) {
        errors[side === "mine" ? MINE_FIELD[key] : key] = message;
      }
    }
  }
  if (Object.keys(errors).length > 0) {
    // 다른 사람이 그 사이 예산 통화를 바꿨으면 화면을 새로 그려 바뀐 통화를 고를 수 있게 한다(#120).
    if (hasCurrencyError(errors)) revalidatePath(tripPath(tripId));
    return { ok: false, errors };
  }
  return { ok: true, plan: { settings, sides: parsedSides } };
}

function sameMoney(a: Money | null, b: Money | null): boolean {
  if (a === null || b === null) return a === b;
  return a.amount === b.amount && a.currency === b.currency;
}

function sameActual(a: ActualMoney | null, b: ActualMoney | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    sameMoney(a, b) &&
    a.paidOn === b.paidOn &&
    a.rate === b.rate &&
    a.rateSource === b.rateSource
  );
}

// 한 쪽의 금액이 그 쪽 처음 값(previous)과 다르면 쓴다. 실패하면 false.
async function writeSide(
  userId: string,
  tripId: string,
  itemId: string,
  settings: TripBudgetConfig,
  { side, amounts, estimateKept }: SideAmounts,
  previous: BudgetItem | null,
): Promise<boolean> {
  const prevEstimate = previous ? estimateOf(previous) : null;
  const prevActual = previous ? actualOf(previous) : null;
  const estimate = estimateKept ? prevEstimate : amounts.estimate;
  try {
    let actual: ActualMoney | null = prevActual;
    if (amounts.actualTouched) {
      actual = amounts.actual
        ? await resolveActualRate(amounts.actual, prevActual, settings)
        : null;
    }
    if (sameMoney(prevEstimate, estimate) && sameActual(prevActual, actual)) {
      return true;
    }
    return await setScheduleItemAmounts(userId, tripId, itemId, side, {
      estimate,
      actual,
    });
  } catch {
    return false;
  }
}

// 바뀐 쪽만 쓴다. 한 쪽이라도 실패하면 false(일정은 이미 저장됨). 다른 쪽은 그대로 시도한다.
async function writeMoney(
  userId: string,
  tripId: string,
  itemId: string,
  plan: MoneyPlan,
  previous: PreviousRows | null,
): Promise<boolean> {
  if (!plan) return true;
  const results = await Promise.all(
    plan.sides.map((entry) =>
      writeSide(
        userId,
        tripId,
        itemId,
        plan.settings,
        entry,
        previous?.[entry.side] ?? null,
      ),
    ),
  );
  return results.every(Boolean);
}

function tripPath(tripId: string): string {
  return `/trips/${tripId}`;
}

// 고른 Google·카카오 장소 값을 비운다(장소를 다시 고르게 할 때).
function withoutPicked(values: ScheduleFields): ScheduleFields {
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
function placeSourceError(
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

// --- 그날 순서 (#41) ---

// 한 번에 저장하는 하루 일정 수 상한(요청 크기 상한).
const MAX_ITEMS_PER_DAY = 200;

// 쓰기 전 그날 순서. 읽지 못하면 null(자리 정하기를 건너뛴다. 일정 저장은 그대로 한다).
async function dayOrderBeforeWrite(
  userId: string,
  tripId: string,
  date: string,
): Promise<OrderItem[] | null> {
  try {
    return await listDayOrder(userId, tripId, date);
  } catch {
    return null;
  }
}

// 넣기·고치기가 성공한 뒤 그날 순서를 규칙대로 다시 쓴다(설계 §5.2). 실패해도 일정은 저장됐으므로 오류로
// 돌려주지 않는다. 그 줄은 맨 뒤나 옛 자리에 보일 수 있고, 끌어 옮기면 다시 맞춰진다.
// 그날 잠금 안에서 쓰기 직전의 순서를 다시 읽어, 그 사이 다른 사람이 다른 일정의 시각을 고쳐 깨진 시각 순서도
// 함께 바로잡는다(#120, settledDayOrder).
async function settleDayOrder(
  userId: string,
  tripId: string,
  date: string,
  before: OrderItem[] | null,
  item: OrderItem,
): Promise<void> {
  // 같은 날에서 시각이 그대로면 순서가 바뀔 일이 없다(잠그지 않는다).
  if (before !== null && orderWithItem(before, item) === null) return;
  try {
    const ok = await withDayOrderLock(
      userId,
      tripId,
      date,
      async ({ current, write }) => {
        const ids = settledDayOrder(before, item.id, current);
        return ids === null || (await write(ids));
      },
    );
    if (!ok) console.warn("[schedule-order] 그날 순서를 모두 쓰지 못했어요.");
  } catch {
    console.warn("[schedule-order] 그날 순서를 쓰지 못했어요.");
  }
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
async function resolveBonePlace(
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
async function writeWithPlace(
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

// 잔뼈에는 내 돈만 적는다(#104 §5.6). 양식이 모임 쪽을 보내도 읽지 않는다(쿼리도 잔뼈의 모임 돈을 막는다, Task 4).
function sidesFor(sides: Side[], bone: boolean): Side[] {
  return bone ? sides.filter((side) => side === "mine") : sides;
}

// 잔뼈 넣기(#104 §5.4): 주인 = 나, 여행 접근만 필요(기록 여행도 됨). 그날 순서(척추 position)는 건드리지 않는다.
async function createBone(
  userId: string,
  tripId: string,
  date: string,
  input: ScheduleInput,
  values: ScheduleFields,
  people: string[] | undefined,
  plan: MoneyPlan,
  prev: ScheduleFormState,
): Promise<ScheduleFormState> {
  const resolved = await resolveBonePlace(userId, tripId, input, null);
  if (resolved.kind === "error") {
    return {
      values,
      errors: { place: resolved.message },
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  let id: string | null;
  try {
    id = await createBoneItem(
      userId,
      tripId,
      input,
      resolved.place === "keep" ? null : resolved.place,
      resolved.copyFromPlaceId,
    );
  } catch {
    return {
      values,
      errors: {},
      formError: SAVE_FAILED,
      savedAt: prev.savedAt,
    };
  }
  if (id === null) {
    // 복사할 장소가 그 사이 지워졌고 여행은 여전히 보이면 장소를 다시 고르게 한다. 아니면 찾을 수 없음.
    if (resolved.copyFromPlaceId !== null && (await getTrip(userId, tripId))) {
      revalidatePath(tripPath(tripId));
      return {
        values: { ...withoutPicked(values), placeId: "" },
        errors: { place: PLACE_GONE },
        formError: null,
        savedAt: prev.savedAt,
      };
    }
    notFound();
  }
  const peopleSaved =
    people === undefined || people.length === 0
      ? true
      : await savePeople(userId, tripId, id, people);
  const moneySaved = await writeMoney(userId, tripId, id, plan, null);
  revalidatePath(tripPath(tripId));
  return {
    values: { ...EMPTY_SCHEDULE_FIELDS, date },
    errors: {},
    formError: null,
    savedAt: Date.now(),
    notice: !peopleSaved
      ? PEOPLE_SAVE_FAILED
      : moneySaved
        ? null
        : MONEY_SAVE_FAILED,
  };
}

export async function createScheduleItemAction(
  tripId: string,
  date: string,
  prev: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readScheduleFields(formData, date);
  // 새 장소의 지역(#247). 다른 칸과 함께 쿼리 전에 읽고 검사한다.
  const regionPick = newPlaceRegionPick(formData);
  const trip = await getTrip(user.id, tripId);
  if (!trip) notFound();
  const parsed = parseScheduleInput(values, trip);
  const bone = parsed.ok && parsed.value.mine;
  // 추가 양식에는 실제 지출 칸이 없다(실제는 완료 체크칸이나 고치기 양식에서, §5.7.3).
  const money = await parseMoney(
    user.id,
    tripId,
    values,
    sidesFor(readSides(formData), bone),
    {
      actualShown: { shared: false, mine: false },
      defaultPaidOn: values.date,
    },
  );
  const people = bone ? readPeople(formData) : undefined;
  if (!parsed.ok || !money.ok || people === null || !regionPick.ok) {
    return {
      values,
      errors: {
        ...(regionPick.ok ? {} : { place: REGION_INVALID }),
        ...(parsed.ok ? {} : parsed.errors),
        ...(money.ok ? {} : money.errors),
      },
      formError: people === null ? PEOPLE_INVALID : null,
      savedAt: prev.savedAt,
    };
  }
  // 여행 종류와 맞지 않는 공급자의 장소는 Google·카카오를 부르기 전에 거절한다(#287).
  const sourceError = placeSourceError(trip.kind, parsed.value);
  if (sourceError) {
    // 맞지 않는 공급자의 고른 장소(꾸민 Google 장소 등)를 양식에 다시 그리지 않는다.
    return {
      values: withoutPicked(values),
      errors: { place: sourceError },
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  if (parsed.value.mine) {
    return createBone(
      user.id,
      tripId,
      date,
      parsed.value,
      values,
      people,
      money.plan,
      prev,
    );
  }
  // 척추는 모두의 것이라 기록(#103)·보기만(#104)은 넣지 못한다(canEdit 이 거짓). 막는 것은 쿼리(spineWritableSql)지만,
  // Google 장소를 고른 요청이면 Google 을 부르기 전에 찾을 수 없음으로 끝낸다.
  if (!trip.canEdit) notFound();

  const before = await dayOrderBeforeWrite(user.id, tripId, parsed.value.date);
  // 콜백 안에서 새 일정 id 를 받아 둔다(그 뒤 그날 순서에 넣는다).
  const created: { id: string | null } = { id: null };
  const outcome = await writeWithPlace(
    user.id,
    tripId,
    trip.detachedAt !== null,
    parsed.value,
    async (input) => {
      created.id = await createScheduleItem(user.id, tripId, input);
      return created.id !== null;
    },
    async (input, coords, region) => {
      created.id = await createScheduleItemWithNewPlace(
        user.id,
        tripId,
        input,
        coords,
        region,
      );
      return created.id !== null;
    },
    async (input, kakao, coords) => {
      created.id = await createScheduleItemWithNewKakaoPlace(
        user.id,
        tripId,
        input,
        kakao,
        coords,
      );
      return created.id !== null;
    },
    regionPick.region,
  );
  if (outcome.kind === "error") {
    const picked = parsed.value.google !== null || parsed.value.kakao !== null;
    return {
      values,
      errors: picked ? { place: outcome.message } : {},
      formError: picked ? null : outcome.message,
      savedAt: prev.savedAt,
    };
  }
  if (outcome.kind === "missed") {
    // 장소를 골랐는데 쓰기가 걸리지 않았고 여행은 여전히 보이면, 고른 장소가 그 사이 지워진 것이다
    // (Google·카카오 장소면 넣는 사이 다른 쪽에서 같은 장소가 들어온 경우 등).
    // 내 여행 안의 일이므로 notFound 대신 장소를 다시 고르게 한다. 여행이 안 보이면 지금처럼 찾을 수 없음.
    if (outcome.placeLinked && (await getTrip(user.id, tripId))) {
      revalidatePath(tripPath(tripId));
      return {
        values: { ...withoutPicked(values), placeId: "" },
        errors: { place: PLACE_GONE },
        formError: null,
        savedAt: prev.savedAt,
      };
    }
    notFound();
  }

  let moneySaved = true;
  if (created.id !== null) {
    await settleDayOrder(user.id, tripId, parsed.value.date, before, {
      id: created.id,
      time: parsed.value.time,
    });
    moneySaved = await writeMoney(
      user.id,
      tripId,
      created.id,
      money.plan,
      null,
    );
  }
  revalidatePath(tripPath(tripId));
  return {
    values: { ...EMPTY_SCHEDULE_FIELDS, date },
    errors: {},
    formError: null,
    savedAt: Date.now(),
    notice: moneySaved ? null : MONEY_SAVE_FAILED,
  };
}

// 잔뼈 고치기(#104 §5.4): 주인만(쿼리의 editableItem). 장소·같이 갈 사람·내 돈을 고친다. 그날 순서는 건드리지 않는다.
async function updateBone(
  userId: string,
  tripId: string,
  item: ScheduleItem,
  input: ScheduleInput,
  values: ScheduleFields,
  people: string[] | undefined,
  plan: MoneyPlan,
  budgetRows: PreviousRows,
  prev: ScheduleFormState,
): Promise<ScheduleFormState> {
  const resolved = await resolveBonePlace(userId, tripId, input, item);
  if (resolved.kind === "error") {
    return {
      values,
      errors: { place: resolved.message },
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  let written: boolean;
  try {
    written = await updateBoneItem(
      userId,
      tripId,
      item.id,
      input,
      resolved.place,
      resolved.copyFromPlaceId,
    );
  } catch {
    return {
      values,
      errors: {},
      formError: SAVE_FAILED,
      savedAt: prev.savedAt,
    };
  }
  if (!written) {
    // 복사할 장소가 그 사이 지워졌고 일정은 여전히 보이면 장소를 다시 고르게 한다. 아니면 찾을 수 없음.
    const current =
      resolved.copyFromPlaceId !== null
        ? await getScheduleItem(userId, tripId, item.id)
        : null;
    if (current) {
      revalidatePath(tripPath(tripId));
      return {
        values: {
          ...withoutPicked(values),
          placeId: "",
          place: current.place ?? "",
        },
        errors: { place: PLACE_GONE },
        formError: null,
        savedAt: prev.savedAt,
      };
    }
    notFound();
  }
  // 저장한 날짜를 돌려준다(updateScheduleItemAction 과 같음, #347).
  const saved = { ...values, date: input.date };
  const peopleSaved = await savePeople(userId, tripId, item.id, people);
  const moneySaved = await writeMoney(
    userId,
    tripId,
    item.id,
    plan,
    budgetRows,
  );
  revalidatePath(tripPath(tripId));
  if (!peopleSaved || !moneySaved) {
    // 일정은 저장됐다. 양식을 연 채 알리고, 다시 저장하면 같은 일정에 사람·금액만 다시 쓴다.
    return {
      values: saved,
      errors: {},
      formError: peopleSaved ? MONEY_SAVE_FAILED : PEOPLE_SAVE_FAILED,
      savedAt: prev.savedAt,
      itemSaved: true,
    };
  }
  return {
    values: saved,
    errors: {},
    formError: null,
    savedAt: Date.now(),
  };
}

export async function updateScheduleItemAction(
  tripId: string,
  itemId: string,
  prev: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  // 고치기는 "누구"를 바꾸지 않는다(#104 §5.4). 양식이 who 를 보내도 보지 않는다.
  const values: ScheduleFields = {
    ...readScheduleFields(formData, null),
    who: "",
  };
  // 새 장소의 지역(#247). 다른 칸과 함께 쿼리 전에 읽고 검사한다.
  const regionPick = newPlaceRegionPick(formData);
  const [trip, item, budgetRows] = await Promise.all([
    getTrip(user.id, tripId),
    getScheduleItem(user.id, tripId, itemId),
    getScheduleBudgetRows(user.id, tripId, itemId),
  ]);
  if (!trip || !item) notFound();
  // 척추·잔뼈는 지금 일정으로 정한다.
  const bone = item.forUserId !== null;
  // 남이 더해 준 잔뼈는 고칠 수 없고, 척추는 기록(#103)·보기만(#104)이 고칠 수 없다(canEdit 이 거짓).
  // 권한은 쿼리(editableItem)가 정하지만, Google 을 부르기 전에 끝낸다.
  if (bone && item.forUserId !== user.id) notFound();
  if (!bone && !trip.canEdit) notFound();
  // 손대지 않은 칸은 지금 저장된 값으로 바꿔 읽는다(#347, form-base.ts): 화면을 켜 둔 사이 다른 사람이 고친 값을 덮지 않는다.
  // 양식에는 보낸 값(values)을 그대로 돌려준다.
  const parsed = parseScheduleInput(
    keepScheduleFields(values, readBase(formData, SCHEDULE_BASE_NAMES), item),
    {
      startDate: trip.startDate,
      endDate: trip.endDate,
      currentDate: item.date,
    },
  );
  // 고치기 양식은 완료와 상관없이 실제 지출 칸을 보인다(미리 결제, #89 §5.6).
  // 그 쪽 실제 칸은 그 칸을 실제로 그린 양식이 보낸 표시(모임 actualShown=1, 내 돈 mineActualShown=1)가 있을 때만 읽는다.
  // 표시가 없으면 칸이 없던 낡은 양식이 다른 탭에서 적은 실제를 지우지 않게 저장된 실제를 그대로 둔다.
  // (완료 풀기가 더는 실제를 지우지 않으므로 "지금도 완료됐거나 실제가 있는가" 검사는 없앴다.)
  const money = await parseMoney(
    user.id,
    tripId,
    values,
    sidesFor(readSides(formData), bone),
    {
      actualShown: {
        shared: formData.get("actualShown") === "1",
        mine: formData.get("mineActualShown") === "1",
      },
      defaultPaidOn: parsed.ok ? parsed.value.date : item.date,
      estimateKept: readEstimateKept(formData),
    },
  );
  const people = bone ? readPeople(formData) : undefined;
  if (!parsed.ok || !money.ok || people === null || !regionPick.ok) {
    return {
      values,
      errors: {
        ...(regionPick.ok ? {} : { place: REGION_INVALID }),
        ...(parsed.ok ? {} : parsed.errors),
        ...(money.ok ? {} : money.errors),
      },
      formError: people === null ? PEOPLE_INVALID : null,
      savedAt: prev.savedAt,
    };
  }
  // 여행 종류와 맞지 않는 공급자의 장소는 Google·카카오를 부르기 전에 거절한다(#287).
  const sourceError = placeSourceError(trip.kind, parsed.value);
  if (sourceError) {
    // 맞지 않는 공급자의 고른 장소(꾸민 Google 장소 등)를 양식에 다시 그리지 않는다.
    return {
      values: withoutPicked(values),
      errors: { place: sourceError },
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  if (bone) {
    return updateBone(
      user.id,
      tripId,
      item,
      parsed.value,
      values,
      people,
      money.plan,
      budgetRows,
      prev,
    );
  }

  // 옮겨 갈(또는 그대로인) 날의 고치기 전 순서. 같은 날이면 이 일정의 고치기 전 자리가 들어 있다.
  const before = await dayOrderBeforeWrite(user.id, tripId, parsed.value.date);
  const outcome = await writeWithPlace(
    user.id,
    tripId,
    trip.detachedAt !== null,
    parsed.value,
    (input) => updateScheduleItem(user.id, tripId, itemId, input),
    (input, coords, region) =>
      updateScheduleItemWithNewPlace(
        user.id,
        tripId,
        itemId,
        input,
        coords,
        region,
      ),
    (input, kakao, coords) =>
      updateScheduleItemWithNewKakaoPlace(
        user.id,
        tripId,
        itemId,
        input,
        kakao,
        coords,
      ),
    regionPick.region,
  );
  if (outcome.kind === "error") {
    const picked = parsed.value.google !== null || parsed.value.kakao !== null;
    return {
      values,
      errors: picked ? { place: outcome.message } : {},
      formError: picked ? null : outcome.message,
      savedAt: prev.savedAt,
    };
  }
  if (outcome.kind === "missed") {
    // 추가와 같다. 일정이 여전히 보이면 고른 장소가 그 사이 지워진 것이므로 장소를 다시 고르게 한다.
    // 글자 칸은 지금 일정의 장소 글자(이어졌던 장소의 이름표)로 채워 돌려준다.
    const current = outcome.placeLinked
      ? await getScheduleItem(user.id, tripId, itemId)
      : null;
    if (current) {
      revalidatePath(tripPath(tripId));
      return {
        values: {
          ...withoutPicked(values),
          placeId: "",
          place: current.place ?? "",
        },
        errors: { place: PLACE_GONE },
        formError: null,
        savedAt: prev.savedAt,
      };
    }
    notFound();
  }

  // 저장한 날짜를 돌려준다: 다른 사람이 옮긴 날짜가 남았으면 화면이 그 날로 갔다고 알린다(#347).
  const saved = { ...values, date: parsed.value.date };
  await settleDayOrder(user.id, tripId, parsed.value.date, before, {
    id: itemId,
    time: parsed.value.time,
  });
  const moneySaved = await writeMoney(
    user.id,
    tripId,
    itemId,
    money.plan,
    budgetRows,
  );
  revalidatePath(tripPath(tripId));
  if (!moneySaved) {
    // 일정은 저장됐다. 양식을 연 채 알리고, 다시 저장하면 같은 일정에 금액만 다시 쓴다.
    return {
      values: saved,
      errors: {},
      formError: MONEY_SAVE_FAILED,
      savedAt: prev.savedAt,
      itemSaved: true,
    };
  }
  return {
    values: saved,
    errors: {},
    formError: null,
    savedAt: Date.now(),
  };
}

// 일정 칸은 그대로 두고 내 돈 쪽 금액만 쓴다(떼어 낸 기록 #103 의 모두 일정 사본: 사본은 보기만 하고 내 돈만 적는다).
// 내 돈 쪽(mine* 칸)만 읽고 쓴다. 양식이 보낸 sides 에서도 "mine" 만 받으므로 모임 쪽은 이 액션으로 쓸 수 없다
// (기록에서는 쿼리의 sideWritable 도 모임 쪽을 막는다). 내 돈 행의 주인은 쿼리가 userId 로 정한다.
// 순서는 updateScheduleItemAction 과 같다: 금액 검증에 그 여행의 통화가 필요해 일정·지금 금액(·예산 설정)을 userId 범위로
// 먼저 읽고(읽기만), 필드를 검증한 뒤, 바뀐 금액만 userId 범위 쿼리로 쓰고 무효화한다.
export async function setScheduleItemMineMoneyAction(
  tripId: string,
  itemId: string,
  prev: ScheduleFormState,
  formData: FormData,
): Promise<ScheduleFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  const values = readScheduleFields(formData, null);
  // 금액 검증에 그 여행의 통화 설정이 필요해 일정·금액을 먼저 읽는다(id 의 uuid 검사는 쿼리 함수가 한다).
  const [item, budgetRows] = await Promise.all([
    getScheduleItem(user.id, tripId, itemId),
    getScheduleBudgetRows(user.id, tripId, itemId),
  ]);
  if (!item) notFound();
  const sides = readSides(formData).filter((side) => side === "mine");
  const money = await parseMoney(user.id, tripId, values, sides, {
    actualShown: {
      shared: false,
      mine: formData.get("mineActualShown") === "1",
    },
    defaultPaidOn: item.date,
  });
  if (!money.ok) {
    return {
      values,
      errors: money.errors,
      formError: null,
      savedAt: prev.savedAt,
    };
  }
  // 예산 설정이 없으면(그 사이 지워짐) 쓸 금액이 없다. 양식은 예산이 있을 때만 열린다.
  if (money.plan === null) {
    return {
      values,
      errors: {},
      formError: SAVE_FAILED,
      savedAt: prev.savedAt,
    };
  }

  const saved = await writeMoney(
    user.id,
    tripId,
    itemId,
    money.plan,
    budgetRows,
  );
  revalidatePath(tripPath(tripId));
  if (!saved) {
    return {
      values,
      errors: {},
      formError: SAVE_FAILED,
      savedAt: prev.savedAt,
    };
  }
  return { values, errors: {}, formError: null, savedAt: Date.now() };
}

// 끌어 놓은 그날 순서를 저장한다(#41). 완료 체크처럼 대상 없음·검증 실패·저장 실패를 똑같이 { ok: false } 로
// 돌려준다(남의 일정이 있는지 드러나지 않게). 보낸 목록이 그날 지금 일정과 다르면(그 사이 다른 창에서 넣거나
// 지움) 저장하지 않는다.
export async function reorderScheduleItemsAction(
  tripId: string,
  date: string,
  orderedIds: string[],
): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (
    typeof tripId !== "string" ||
    typeof date !== "string" ||
    !isValidIsoDate(date) ||
    !Array.isArray(orderedIds) ||
    orderedIds.length === 0 ||
    orderedIds.length > MAX_ITEMS_PER_DAY ||
    !orderedIds.every((id) => typeof id === "string" && isUuid(id)) ||
    new Set(orderedIds).size !== orderedIds.length
  ) {
    return { ok: false };
  }

  try {
    // 잔뼈는 순서를 저장하지 않는다(#104). 잔뼈가 보이는 화면이 그날 전체 id 를 보내도 되도록 내게 보이는
    // 그날 잔뼈 id 만 떼고 척추 순서만 저장한다. 그 밖에 모르는 id 는 그대로 남아 isReorderOf 가 거른다.
    const boneIds = new Set(
      (await listScheduleItems(user.id, tripId))
        .filter((item) => item.date === date && item.forUserId !== null)
        .map((item) => item.id),
    );
    const spineIds = orderedIds.filter((id) => !boneIds.has(id));
    if (spineIds.length === 0) return { ok: false };
    // 검사와 쓰기를 그날 잠금 안에서 한다(#120). 그 사이 다른 순서 쓰기가 끼지 않는다.
    const saved = await withDayOrderLock(
      user.id,
      tripId,
      date,
      async ({ current, write }) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        if (
          !isReorderOf(
            spineIds,
            current.map((item) => item.id),
          )
        ) {
          return false;
        }
        const next = spineIds.map((id) => byId.get(id) as OrderItem);
        if (!keepsTimeOrder(next)) return false;
        return write(spineIds);
      },
    );
    if (!saved) return { ok: false };
  } catch {
    return { ok: false };
  }

  revalidatePath(tripPath(tripId));
  return { ok: true };
}

// 줄에서 바로 부르는 낙관적 갱신이라, 대상 없음과 저장 실패를 똑같이 { ok: false } 로 돌려준다
// (반응이 같으므로 남의 일정이 있는지 드러나지 않는다).
export async function setScheduleItemDoneAction(
  tripId: string,
  itemId: string,
  done: boolean,
): Promise<{ ok: boolean }> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (typeof done !== "boolean") return { ok: false };

  let updated: boolean;
  try {
    // 완료를 풀어도 실제 지출은 지우지 않는다(#89 §5.6: 미리 결제한 일정, 사람마다인 실제).
    updated = await setScheduleItemDone(user.id, tripId, itemId, done);
  } catch {
    return { ok: false };
  }
  if (!updated) return { ok: false };

  revalidatePath(tripPath(tripId));
  return { ok: true };
}

// 지우기·빠지기가 0행일 때. 여행은 볼 수 있는데 일정이 보이지 않으면 이미 지운 것으로 보고 목록만 새로 고친다:
// 다른 사람이 먼저 지웠거나, 지운 뒤 응답만 끊겨 다시 누른 경우(#337, 지출 #277 과 같음). 볼 수 있는데 지울 수 없으면 찾을 수 없음.
async function assertItemGone(
  userId: string,
  tripId: string,
  itemId: string,
): Promise<void> {
  const [trip, item] = await Promise.all([
    getTrip(userId, tripId),
    getScheduleItem(userId, tripId, itemId),
  ]);
  if (!trip || item) notFound();
}

export async function deleteScheduleItemAction(
  tripId: string,
  itemId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");

  if (!(await deleteScheduleItem(user.id, tripId, itemId))) {
    await assertItemGone(user.id, tripId, itemId);
  }

  revalidatePath(tripPath(tripId));
}

// 남이 더해 준 잔뼈에서 스스로 빠진다(#104 §5.4). 내 그 잔뼈 내 돈은 일정 밖으로 옮긴다(쿼리 한 문).
// 사람이 아니거나(내 잔뼈·척추 포함) 볼 수 없으면 찾을 수 없음.
export async function leaveScheduleItemAction(
  tripId: string,
  itemId: string,
): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (typeof tripId !== "string" || typeof itemId !== "string") notFound();

  if (!(await leaveScheduleItem(user.id, tripId, itemId))) {
    await assertItemGone(user.id, tripId, itemId);
  }

  revalidatePath(tripPath(tripId));
}
