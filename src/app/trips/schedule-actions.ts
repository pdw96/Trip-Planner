"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { getScheduleBudgetRows } from "@/db/queries/budget";
import {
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
  setScheduleItemPeople,
  updateBoneItem,
  updateScheduleItem,
  updateScheduleItemWithNewKakaoPlace,
  updateScheduleItemWithNewPlace,
  withDayOrderLock,
} from "@/db/queries/schedule-items";
import { getTrip } from "@/db/queries/trips";
import type { ScheduleItem } from "@/db/schema";
import {
  keepScheduleFields,
  readBase,
  SCHEDULE_BASE_NAMES,
} from "@/lib/form-base";
import { isUuid } from "@/lib/ids";
import { newPlaceRegionPick } from "@/lib/region-pick";
import {
  EMPTY_SCHEDULE_FIELDS,
  parseScheduleInput,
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
import {
  MONEY_SAVE_FAILED,
  PEOPLE_INVALID,
  PEOPLE_SAVE_FAILED,
  REGION_INVALID,
  SAVE_FAILED,
} from "./messages";
import {
  type MoneyPlan,
  type PreviousRows,
  parseMoney,
  readEstimateKept,
  readSides,
  sidesFor,
  writeMoney,
} from "./schedule-money";
import {
  placeSourceError,
  resolveBonePlace,
  withoutPicked,
  writeWithPlace,
} from "./schedule-place";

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

function tripPath(tripId: string): string {
  return `/trips/${tripId}`;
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
