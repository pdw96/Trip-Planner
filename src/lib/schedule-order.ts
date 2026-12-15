// 하루 일정 순서 규칙(#41, 설계 §5.2). node --test 로 시험하므로 다른 모듈을 import 하지 않는다.
// 시각 있는 일정끼리는 늘 시각 순(같은 시각끼리는 어느 순서든)이고, 시각 없는 일정은 어디든 둔다.
// 서버의 순서 저장 검증·넣기·고치기 뒤 자리와 브라우저의 끌기 판정이 같은 함수를 쓴다.

// time 은 "HH:MM" 또는 DB 의 "HH:MM:SS". 비교는 앞 5글자로 한다.
export type OrderItem = { id: string; time: string | null };

function minutes(time: string | null): string | null {
  return time === null ? null : time.slice(0, 5);
}

// 시각 있는 일정만 골라 보면 시각이 줄지 않는다.
export function keepsTimeOrder(items: OrderItem[]): boolean {
  let last: string | null = null;
  for (const item of items) {
    const time = minutes(item.time);
    if (time === null) continue;
    if (last !== null && time < last) return false;
    last = time;
  }
  return true;
}

// 새로 들어오는 일정의 자리. 시각 없음 → 맨 뒤. 시각 있음 → 시각이 더 늦은 첫 일정 바로 앞, 없으면 맨 뒤
// (사이에 시각 없는 일정 무리가 있으면 그 무리 뒤, 곧 다음 확정 일정 바로 앞).
export function insertByTime(order: OrderItem[], item: OrderItem): OrderItem[] {
  const time = minutes(item.time);
  const at =
    time === null
      ? -1
      : order.findIndex((other) => {
          const otherTime = minutes(other.time);
          return otherTime !== null && otherTime > time;
        });
  if (at === -1) return [...order, item];
  return [...order.slice(0, at), item, ...order.slice(at)];
}

// 넣기·고치기 뒤 그날 순서(id 목록). before 는 쓰기 전 그날 순서다.
// item 이 before 에 없으면(새 일정, 다른 날에서 옮겨 옴) insertByTime. 있으면(같은 날 고치기):
// 시각이 그대로면 null(쓸 필요 없음), 시각을 지웠거나 새 시각이 그 자리에서도 시각 순이면 그 자리,
// 아니면 빼고 insertByTime.
export function orderWithItem(
  before: OrderItem[],
  item: OrderItem,
): string[] | null {
  const index = before.findIndex((other) => other.id === item.id);
  if (index === -1) return insertByTime(before, item).map((x) => x.id);
  if (minutes(before[index].time) === minutes(item.time)) return null;
  const replaced = before.with(index, item);
  if (item.time === null || keepsTimeOrder(replaced)) {
    return replaced.map((x) => x.id);
  }
  const rest = before.filter((other) => other.id !== item.id);
  return insertByTime(rest, item).map((x) => x.id);
}

// 보낸 순서가 그날 지금 일정들을 빠짐·더함·중복 없이 다시 늘어놓은 것인가.
export function isReorderOf(ids: string[], current: string[]): boolean {
  const set = new Set(ids);
  if (set.size !== ids.length || ids.length !== current.length) return false;
  return current.every((id) => set.has(id));
}

// 잔뼈 걸기(#104, 설계 §5.5). dayItems 는 한 날 일정을 지금 정렬대로 늘어놓은 것.
// 척추(forUserId null)는 저장된 순서 그대로, 잔뼈는 시각으로 척추 사이에 걸고 순서를 바꾸지 않는다.
// 척추의 기준 시각 = 자기 시각, 없으면 앞 척추의 기준 시각, 맨 앞이면 하루 시작("00:00").
// 시각 있는 잔뼈는 기준 시각 ≤ 잔뼈 시각인 마지막 척추 바로 뒤(없으면 맨 앞), 시각 없는 잔뼈는 맨 뒤.
export function hangBones<
  T extends { id: string; time: string | null; forUserId: string | null },
>(dayItems: T[]): T[] {
  const spine = dayItems.filter((item) => item.forUserId === null);
  const bones = dayItems.filter((item) => item.forUserId !== null);
  if (bones.length === 0) return [...dayItems];
  let base = "00:00";
  const bases = spine.map((item) => {
    base = minutes(item.time) ?? base;
    return base;
  });
  // slots[i] = i 번째 척추 바로 뒤에 걸리는 잔뼈, slots[-1] 은 맨 앞(front).
  const front: T[] = [];
  const after: T[][] = spine.map(() => []);
  const tail: T[] = [];
  for (const bone of bones) {
    const time = minutes(bone.time);
    if (time === null) {
      tail.push(bone);
      continue;
    }
    const at = bases.findLastIndex((b) => b <= time);
    (at === -1 ? front : after[at]).push(bone);
  }
  return [
    ...front,
    ...spine.flatMap((item, i) => [item, ...after[i]]),
    ...tail,
  ];
}

// 시각 있는 일정끼리만 시각 순으로 다시 늘어놓는다. 시각 없는 일정과, 시각 있는 일정들이 차지한 자리는 그대로다.
// 같은 시각끼리는 지금 순서를 지킨다. 이미 시각 순이면 같은 순서다.
export function sortTimesInPlace<T extends OrderItem>(items: T[]): T[] {
  const timed = items
    .filter((item) => item.time !== null)
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const ta = minutes(a.item.time) as string;
      const tb = minutes(b.item.time) as string;
      return ta < tb ? -1 : ta > tb ? 1 : a.i - b.i;
    })
    .map(({ item }) => item);
  let next = 0;
  return items.map((item) => (item.time === null ? item : timed[next++]));
}

// 그 일정이 지금 자리에서 앞의 시각 있는 일정보다 이르지 않고 뒤의 것보다 늦지 않은가(시각 없으면 늘 맞음).
function fitsInPlace(items: OrderItem[], id: string): boolean {
  const index = items.findIndex((x) => x.id === id);
  const time = minutes(items[index].time);
  if (time === null) return true;
  return items.every((other, i) => {
    const t = minutes(other.time);
    if (t === null || i === index) return true;
    return i < index ? t <= time : t >= time;
  });
}

// 넣기·고치기 뒤 그날 순서(#41, #120). 날짜별 잠금 안에서 쓰기 직전의 그날 순서(current, DB 의 시각)를 읽어 부른다.
// before 는 쓰기 전에 읽은 그날 순서(읽지 못했으면 null)로, 그 일정이 원래 이 날에 있었는지만 본다. 자리는 before 가
// 아니라 current 에서 정한다 — 그 사이 다른 사람이 끌어 옮긴 순서를 덮어쓰지 않게. 규칙은 orderWithItem 과 같다:
// 이 날에 있던 일정은 새 시각이 그 자리에서도 시각 순이면(시각을 지웠으면) 그 자리, 아니면 빼서 시각대로 넣는다.
// 새로 들어온 일정은 시각대로 넣는다. 끝으로, 그 사이 남이 다른 일정의 시각을 고쳐 시각 순이 깨졌으면 시각 있는
// 일정끼리 바로잡는다 — 두 사람이 거의 같은 순간에 시각을 고치면 각자 옛 순서로 자리를 계산해 어긋났다.
// 쓸 것이 없으면(지금 순서 그대로) null.
export function settledDayOrder(
  before: OrderItem[] | null,
  itemId: string,
  current: OrderItem[],
): string[] | null {
  const currentIds = current.map((x) => x.id);
  const item = current.find((x) => x.id === itemId);
  let base = current;
  if (item) {
    const wasHere = before?.some((x) => x.id === itemId) ?? null;
    const rest = current.filter((x) => x.id !== itemId);
    // 이 날에 있던 일정(또는 모름)이고 지금 자리에서 앞뒤와 시각 순이면 그대로, 아니면 빼서 시각대로 넣는다.
    if (wasHere === false || !fitsInPlace(current, itemId)) {
      base = insertByTime(rest, item);
    }
  }
  const ids = sortTimesInPlace(base).map((x) => x.id);
  return ids.every((id, i) => id === currentIds[i]) ? null : ids;
}
