import { tripDays } from "./schedule.ts";

// 회원이나 여행 ID가 전혀 필요 없는 순수 날짜 계산만 요청 사이에서 재사용한다.
export function createCalendar(limit = 64) {
  const entries = new Map<string, ReturnType<typeof tripDays>>();
  return (start: string, end: string) => {
    const key = `${start}/${end}`;
    const hit = entries.get(key);
    if (hit) return hit;
    const days = tripDays(start, end);
    if (days.length > 90 || !days.length) return days;
    for (const day of days) Object.freeze(day);
    Object.freeze(days);
    if (entries.size >= limit) {
      const first = entries.keys().next();
      if (!first.done) entries.delete(first.value);
    }
    entries.set(key, days);
    return days;
  };
}
