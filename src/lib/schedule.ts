// 일정표의 날짜 칸, 일정 묶기·정렬, 표시 문구. node --test 로 시험하므로 schedule-order.ts 말고는 import 하지 않는다.
// 날짜는 "YYYY-MM-DD" 문자열, 계산은 UTC 로만 해서 서버·브라우저 시간대의 영향을 받지 않는다.

import { hangBones } from "./schedule-order.ts";

export type SortableItem = {
  id: string;
  // 척추는 null, 잔뼈는 주인(#104). 잔뼈는 position 이 없고 시각으로 척추 사이에 걸린다.
  forUserId: string | null;
  date: string;
  time: string | null;
  createdAt: Date;
  // 그날 안의 순서(#41). 비어 있으면 아직 순서를 저장하지 않은 날이라 시각 순을 쓴다.
  position: number | null;
};

export type TripDay = { date: string; dayNumber: number; label: string };

export type ScheduleGroups<T> = {
  days: { day: TripDay; items: T[] }[];
  outside: { date: string; label: string; items: T[] }[];
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_MS = 24 * 60 * 60 * 1000;

function parts(date: string): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number);
  return [year, month, day];
}

function toUtc(date: string): Date {
  const [year, month, day] = parts(date);
  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(date: string, days: number): string {
  const [year, month, day] = parts(date);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

// "12월 6일 (일)", withYear 면 "2027년 1월 1일 (금)".
export function dateLabel(date: string, withYear: boolean): string {
  const [year, month, day] = parts(date);
  const weekday = WEEKDAYS[toUtc(date).getUTCDay()];
  return `${withYear ? `${year}년 ` : ""}${month}월 ${day}일 (${weekday})`;
}

// 날짜 줄(칩 옆)에 쓰는 짧은 꼴 "12.28 (월)". 폭 360px 에서 긴 여행의 1일차를 고르면 "12월 28일 (월)" 이 들어가지 않아
// 줄이 옮겨 가며 [전체]·달력이 밖으로 밀렸다(#120, 사용자 결정 2026-12-16). 다른 곳은 dateLabel 그대로.
export function shortDateLabel(date: string): string {
  const [, month, day] = parts(date);
  return `${month}.${day} (${WEEKDAYS[toUtc(date).getUTCDay()]})`;
}

// 여행 기간의 모든 날. label 은 "1일차 · 12월 3일 (목)".
// 날짜 문자열끼리 비교하며 하루씩 더하면 9999-12-31 다음 날("+010000-…")이 더 작게 비교되어 끝나지 않으므로 일수로 센다.
export function tripDays(startDate: string, endDate: string): TripDay[] {
  const count =
    Math.round(
      (toUtc(endDate).getTime() - toUtc(startDate).getTime()) / DAY_MS,
    ) + 1;
  return Array.from({ length: Math.max(count, 0) }, (_, i) => {
    const date = addDays(startDate, i);
    return {
      date,
      dayNumber: i + 1,
      label: `${i + 1}일차 · ${dateLabel(date, false)}`,
    };
  });
}

// 날짜 → 순서(#41, 비어 있으면 뒤) → 시각 있는 것(시각 순) → 시각 없는 것 → 만든 순서 → id.
// listScheduleItems 의 SQL 정렬과 같아야 한다.
export function compareScheduleItems(a: SortableItem, b: SortableItem): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.position !== b.position) {
    if (a.position === null) return 1;
    if (b.position === null) return -1;
    return a.position - b.position;
  }
  if (a.time !== b.time) {
    if (a.time === null) return 1;
    if (b.time === null) return -1;
    return a.time < b.time ? -1 : 1;
  }
  const created = a.createdAt.getTime() - b.createdAt.getTime();
  if (created !== 0) return created;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// 여행 기간 안의 일정은 날짜 칸별로, 밖의 일정은 날짜별로 따로 묶는다(날짜를 줄여도 일정을 잃지 않게).
export function groupSchedule<T extends SortableItem>(
  items: T[],
  startDate: string,
  endDate: string,
  calendar = tripDays(startDate, endDate),
): ScheduleGroups<T> {
  const sortedItems = [...items].sort(compareScheduleItems);
  // 정렬된 항목을 한 번만 순회한다. 날마다 전체 일정을 다시 필터링하지 않는다.
  const byDate = new Map<string, T[]>();
  const startYear = startDate.slice(0, 4);
  const outside: ScheduleGroups<T>["outside"] = [];
  for (const item of sortedItems) {
    if (item.date >= startDate && item.date <= endDate) {
      const group = byDate.get(item.date);
      if (group) group.push(item);
      else byDate.set(item.date, [item]);
      continue;
    }
    const last = outside.at(-1);
    if (last?.date === item.date) {
      last.items.push(item);
    } else {
      outside.push({
        date: item.date,
        label: dateLabel(item.date, item.date.slice(0, 4) !== startYear),
        items: [item],
      });
    }
  }
  for (const group of outside) group.items = hangBones(group.items);
  const days = calendar.map((day) => ({
    day,
    items: hangBones(byDate.get(day.date) ?? []),
  }));
  return { days, outside };
}

// DB 의 time 은 "09:30:00" 으로 온다. 화면과 입력칸은 "09:30".
export function displayTime(time: string | null): string {
  return time === null ? "" : time.slice(0, 5);
}

// API 키 없이 쓰는 Google 지도 검색 주소. 휴대폰에서는 대개 지도 앱이 열린다.
export function mapsSearchUrl(place: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

// 일정 양식에서 고른 Google 장소가 이미 이 여행의 장소면 그 장소 id(#35). 없으면 null.
export function existingPlaceIdFor(
  googlePlaceId: string,
  places: { id: string; googlePlaceId: string | null }[],
): string | null {
  return places.find((p) => p.googlePlaceId === googlePlaceId)?.id ?? null;
}
