// 휴대폰 홈 머리의 내 정보 동그라미에 넣을 이름 첫 글자(#241). 순수 모듈이라 다른 모듈을 import 하지 않는다.
// 글자 단위(grapheme)로 잘라 이모지·결합 문자가 반쪽으로 나뉘지 않게 하고, 로마자는 대문자로 보인다.
// 이름이 비었으면(Google 이 이름을 주지 않은 경우) 빈 문자열 — 쓰는 쪽이 대신할 모양을 고른다.
export function nameInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  const segments = new Intl.Segmenter("ko", {
    granularity: "grapheme",
  }).segment(trimmed);
  const first = segments[Symbol.iterator]().next().value?.segment ?? "";
  return first.toLocaleUpperCase("ko");
}
