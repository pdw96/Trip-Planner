import { createHash, timingSafeEqual } from "node:crypto";

// 통계 주소(GET /api/internal/stats, #139 설계 §5.2)를 지키는 부분: 열쇠 비교와 하루 단위 날짜. 위험 경로다
// (이것이 바뀌면 열쇠 없이 열리거나 값이 하루보다 자주 바뀐다). 순수 함수라 테스트로도 막는다.

export function kstDate(now: Date): string {
  // en-CA 는 YYYY-MM-DD 모양이다.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const sha256 = (value: string) => createHash("sha256").update(value).digest();

// 길이가 달라도 시간이 새지 않도록 해시끼리 비교한다. 열쇠가 설정되지 않은 배포에서는 늘 false.
export function keyMatches(
  given: string | null,
  expected: string | undefined,
): boolean {
  if (!expected || !given) return false;
  return timingSafeEqual(sha256(given), sha256(expected));
}
