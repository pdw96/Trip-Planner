// 고치기 양식에서 손대지 않은 칸을 가린다(#347). 양식은 열 때의 값도 함께 보내고(form-base-fields.tsx), 서버는 보낸 값이
// 그 값과 같은 칸을 쓰지 않는다 — 화면을 켜 둔 사이 다른 사람이 고친 값을 옛 값으로 덮지 않게.
// 두 사람이 같은 칸을 고치면 나중에 저장한 값이 남는다.
// 열 때의 값은 클라이언트가 보내지만 "이 칸을 쓸지"만 정한다. 쓰는 값의 검증과 권한은 그대로 서버가 한다.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export type FormBase = Partial<Record<string, string>>;

export function baseName(name: string): string {
  return `base.${name}`;
}

// 보내지 않은 칸은 넣지 않는다(배포 전에 연 화면은 하나도 보내지 않는다).
export function readBase(
  formData: FormData,
  names: readonly string[],
): FormBase {
  const base: FormBase = {};
  for (const name of names) {
    const value = formData.get(baseName(name));
    if (typeof value === "string") base[name] = value;
  }
  return base;
}

// 여러 줄 글자는 보낼 때 줄바꿈이 CRLF 로 바뀔 수 있다.
function sameText(a: string, b: string): boolean {
  return a.replace(/\r\n?/g, "\n") === b.replace(/\r\n?/g, "\n");
}

// 열 때의 값을 모르는 칸은 고친 칸으로 본다.
export function untouched<K extends string>(
  base: FormBase,
  sent: Record<K, string>,
  name: K,
): boolean {
  const before = base[name];
  return before !== undefined && sameText(before, sent[name]);
}

// 한 번이라도 고쳐 보낸 칸은 뺀다. 저장은 됐는데 응답이 끊겼거나 금액만 실패한 뒤 처음 값으로 되돌리면
// 그것도 고친 것이라, 처음 값과 같다고 건너뛰면 안 된다.
export function remainingBase(
  base: FormBase,
  returned: Partial<Record<string, string>>,
): FormBase {
  return Object.fromEntries(
    Object.entries(base).filter(
      ([name, value]) =>
        value !== undefined && sameText(value, returned[name] ?? ""),
    ),
  );
}

// 일정 고치기 양식이 열 때의 값을 보내는 칸. 고른 새 장소(googlePlaceId·kakaoPlaceId)는 처음에 늘 빈 값이다.
export const SCHEDULE_BASE_NAMES = [
  "date",
  "time",
  "title",
  "memo",
  "place",
  "placeId",
  "googlePlaceId",
  "kakaoPlaceId",
] as const;

type ScheduleBaseFields = Record<(typeof SCHEDULE_BASE_NAMES)[number], string>;

export type CurrentSchedule = {
  date: string;
  time: string | null;
  title: string | null;
  memo: string | null;
  place: string | null;
  placeId: string | null;
};

// 손대지 않은 칸을 지금 저장된 일정의 값으로 바꾼다. 장소 칸들은 한 덩어리로 본다.
export function keepScheduleFields<F extends ScheduleBaseFields>(
  sent: F,
  base: FormBase,
  current: CurrentSchedule,
): F {
  const kept = { ...sent };
  if (untouched(base, sent, "date")) kept.date = current.date;
  // DB 의 시각은 "HH:MM:SS", 양식은 "HH:MM".
  if (untouched(base, sent, "time")) {
    kept.time = current.time?.slice(0, 5) ?? "";
  }
  if (untouched(base, sent, "title")) kept.title = current.title ?? "";
  if (untouched(base, sent, "memo")) kept.memo = current.memo ?? "";
  const placeUntouched =
    untouched(base, sent, "googlePlaceId") &&
    untouched(base, sent, "kakaoPlaceId") &&
    untouched(base, sent, "placeId") &&
    // 이어진 장소를 고른 양식에는 글자 칸이 없어 place 를 보내지 않는다.
    (sent.placeId !== "" || untouched(base, sent, "place"));
  if (placeUntouched) {
    kept.place = current.place ?? "";
    kept.placeId = current.placeId ?? "";
  }
  return kept;
}
