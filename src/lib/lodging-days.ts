// 장소 삭제 확인 창(#118). 장소를 지우면 그 장소를 숙소로 정한 날부터 숙소 없음이 되므로
// 어느 날이 비는지 알린다. node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

type NightDay = {
  dayNumber: number;
  hasNight: boolean;
  nightBaseId: string | null;
};

// 일차 순서로 받은 날들 중 placeId 가 그날 숙소인 구간의 첫 일차들. 밤이 없는 날(마지막 날)은 세지 않는다.
export function lodgingStartDays(
  days: readonly NightDay[],
  placeId: string,
): number[] {
  const starts: number[] = [];
  let previous: string | null = null;
  for (const day of days) {
    const base = day.hasNight ? day.nightBaseId : null;
    if (base === placeId && previous !== placeId) starts.push(day.dayNumber);
    previous = base;
  }
  return starts;
}

export function deletePlaceConfirmText(startDays: readonly number[]): string {
  const question = "이 장소를 삭제할까요?";
  if (startDays.length === 0) return question;
  const days = startDays.map((n) => `${n}일차`).join(", ");
  return `${question}\n${days}부터 숙소가 비게 됩니다.`;
}
