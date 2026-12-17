// 여행 입력 검증. 서버(Server Action)에서 쓰고, node --test 로 시험하므로 다른 모듈을 import 하지 않는다.
// 날짜 규칙은 DB 의 trips_dates_check(end_date >= start_date)와 같다.

export type TripFields = {
  title: string;
  startDate: string;
  endDate: string;
  notes: string;
};

export type TripInput = {
  title: string;
  startDate: string;
  endDate: string;
  notes: string | null;
};

export type TripFieldErrors = Partial<Record<keyof TripFields, string>> & {
  kind?: string;
};

export type TripInputResult =
  | { ok: true; value: TripInput }
  | { ok: false; errors: TripFieldErrors };

export type TripFormState = {
  values: TripFields;
  // 오류로 양식이 다시 그려져도 고른 종류가 남게 돌려준다(없으면 고르지 않은 것).
  kind?: string;
  errors: TripFieldErrors;
  formError: string | null;
};

export const EMPTY_TRIP_FIELDS: TripFields = {
  title: "",
  startDate: "",
  endDate: "",
  notes: "",
};

export const TRIP_MAX_DAYS = 365;

const NAME_MAX = 100;
const NOTES_MAX = 2000;

// 글자 수는 코드 포인트 기준이다 (이모지 하나 = 1자).
function length(value: string): number {
  return [...value].length;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.toISOString().slice(0, 10) === value;
}

// 시작일을 1일째로 센 TRIP_MAX_DAYS 일째 날짜. 달력과 검증이 같은 값을 쓴다.
export function lastAllowedEnd(startDate: string): string {
  const [year, month, day] = startDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + TRIP_MAX_DAYS - 1));
  // 9999년 끝 가까이에서는 연도가 5자리가 되어 문자열 비교가 깨지므로 막는다.
  if (date.getUTCFullYear() > 9999) return "9999-12-31";
  return date.toISOString().slice(0, 10);
}

function checkName(value: string, emptyMessage: string): string | undefined {
  if (value === "") return emptyMessage;
  if (length(value) > NAME_MAX) return `${NAME_MAX}자 이하로 입력해 주세요.`;
  return undefined;
}

function checkDate(value: string, emptyMessage: string): string | undefined {
  if (value === "") return emptyMessage;
  if (!isValidIsoDate(value)) return "날짜를 올바르게 입력해 주세요.";
  return undefined;
}

export function parseTripInput(raw: TripFields): TripInputResult {
  const title = raw.title.trim();
  const startDate = raw.startDate.trim();
  const endDate = raw.endDate.trim();
  const notes = raw.notes.trim();

  const errors: TripFieldErrors = {};
  const titleError = checkName(title, "여행 이름을 입력해 주세요.");
  if (titleError) errors.title = titleError;
  const startError = checkDate(startDate, "시작 날짜를 입력해 주세요.");
  if (startError) errors.startDate = startError;
  const endError = checkDate(endDate, "끝 날짜를 입력해 주세요.");
  if (endError) errors.endDate = endError;
  if (!startError && !endError && endDate < startDate) {
    errors.endDate = "끝 날짜는 시작 날짜와 같거나 그 뒤여야 해요.";
  } else if (!startError && !endError && endDate > lastAllowedEnd(startDate)) {
    errors.endDate = `여행 기간은 최대 ${TRIP_MAX_DAYS}일이에요.`;
  }
  if (length(notes) > NOTES_MAX) {
    errors.notes = `${NOTES_MAX}자 이하로 입력해 주세요.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      startDate,
      endDate,
      notes: notes || null,
    },
  };
}

// 여행 종류. 순수 모듈 규칙상 src/lib/trip-kind.ts 의 TRIP_KINDS 값을 여기에 다시 적는다(같은지는 trip-input.test.mjs 가 본다).
export const KIND_VALUES = ["domestic", "overseas"] as const;
const KIND_REQUIRED = "국내 여행인지 해외 여행인지 골라 주세요.";

// required 는 카카오 기능이 켜졌는지(종류 칸이 보이는지). 꺼졌으면 보낸 값을 무시하고 null 이다.
export function parseTripKind(
  raw: string,
  required: boolean,
):
  | { ok: true; kind: (typeof KIND_VALUES)[number] | null }
  | { ok: false; error: string } {
  if (!required) return { ok: true, kind: null };
  const kind = KIND_VALUES.find((value) => value === raw);
  if (!kind) return { ok: false, error: KIND_REQUIRED };
  return { ok: true, kind };
}
