// "가 볼 곳" 을 일정 미지정·지정으로 나눈다(#210). 지정 판정은 부르는 쪽이 준다(PanelPlace.scheduled: 보이는 일정의 일차가
// 있거나 남의 나만 일정이 쓴 장소 — map-section.tsx). 각 묶음은 입력 순서를 지킨다
// (기준점 가까운 순 정렬을 그대로 쓴다). 순수 함수 — npm test 가 직접 읽으므로 다른 모듈을 import 하지 않는다.
export function splitByScheduled<T>(
  rows: readonly T[],
  isScheduled: (row: T) => boolean,
): { unscheduled: T[]; scheduled: T[] } {
  const unscheduled: T[] = [];
  const scheduled: T[] = [];
  for (const row of rows) {
    (isScheduled(row) ? scheduled : unscheduled).push(row);
  }
  return { unscheduled, scheduled };
}

// 장소마다 그 장소를 쓴 일정의 일차("N일차 일정", 일정 미지정·지정 나누기). 여행 기간 밖 날짜는 셈하지 않는다.
// 모두의 일정은 place_id 로 잇는다. 나만 일정(잔뼈, for_user_id 있음)은 place_id 가 늘 비고 장소를 자기 칸
// (Google 이면 place_google_id, 카카오면 place_kakao_id #287)에 두므로, 같은 Google(카카오) 장소인 "가 볼 곳" 장소에 센다
// (#210 배포 뒤 사용자 확인). 한 행은 둘 중 하나만 갖는다.
// items 는 이 사용자가 볼 수 있는 일정뿐이어야 한다(listScheduleItems). 그래서 나만 일정은 내 것과, 남이 나를 함께 가는
// 사람으로 넣은 것(내 동선에도 들어간다)을 센다.
export function scheduleDaysByPlace(
  items: readonly {
    date: string;
    placeId: string | null;
    forUserId: string | null;
    placeGoogleId: string | null;
    placeKakaoId: string | null;
  }[],
  places: readonly {
    id: string;
    googlePlaceId: string | null;
    kakaoPlaceId: string | null;
  }[],
  dayNumberOf: ReadonlyMap<string, number>,
): Map<string, number[]> {
  const idsByGoogleId = new Map<string, string[]>();
  const idsByKakaoId = new Map<string, string[]>();
  for (const p of places) {
    if (p.googlePlaceId !== null) {
      idsByGoogleId.set(p.googlePlaceId, [
        ...(idsByGoogleId.get(p.googlePlaceId) ?? []),
        p.id,
      ]);
    }
    if (p.kakaoPlaceId !== null) {
      idsByKakaoId.set(p.kakaoPlaceId, [
        ...(idsByKakaoId.get(p.kakaoPlaceId) ?? []),
        p.id,
      ]);
    }
  }
  const days = new Map<string, Set<number>>();
  for (const item of items) {
    const dayNumber = dayNumberOf.get(item.date);
    if (dayNumber === undefined) continue;
    const placeIds =
      item.placeId !== null
        ? [item.placeId]
        : item.forUserId === null
          ? []
          : item.placeGoogleId !== null
            ? (idsByGoogleId.get(item.placeGoogleId) ?? [])
            : item.placeKakaoId !== null
              ? (idsByKakaoId.get(item.placeKakaoId) ?? [])
              : [];
    for (const id of placeIds) {
      const set = days.get(id) ?? new Set<number>();
      set.add(dayNumber);
      days.set(id, set);
    }
  }
  return new Map(
    [...days].map(([id, set]) => [id, [...set].sort((a, b) => a - b)]),
  );
}
