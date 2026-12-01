// 동시에 limit 개까지만 돌리는 map(#133: Geocoding 분당 한도에 한꺼번에 몰리지 않게). 결과 순서는 입력 순서.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    },
  );
  await Promise.all(workers);
  return out;
}
