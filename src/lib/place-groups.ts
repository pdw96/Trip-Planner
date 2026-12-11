// "가 볼 곳" 을 일정 미지정·지정으로 나눈다(#210). 일정 일차가 하나라도 있으면 지정. 각 묶음은 입력 순서를 지킨다
// (기준점 가까운 순 정렬을 그대로 쓴다). 순수 함수 — npm test 가 직접 읽으므로 다른 모듈을 import 하지 않는다.
export function splitByScheduled<T>(
  rows: readonly T[],
  daysOf: (row: T) => readonly number[],
): { unscheduled: T[]; scheduled: T[] } {
  const unscheduled: T[] = [];
  const scheduled: T[] = [];
  for (const row of rows) {
    (daysOf(row).length > 0 ? scheduled : unscheduled).push(row);
  }
  return { unscheduled, scheduled };
}
