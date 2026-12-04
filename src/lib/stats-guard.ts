import { timingSafeEqual } from "node:crypto";

// 기계가 부르는 내부 주소(src/app/api/internal/**)를 지키는 부분: 열쇠 비교, Bearer 열쇠 꺼내기, 하루 단위 날짜.
// 통계 주소(#139 설계 §5.2)와 만료 세션 정리 주소(#194 설계 §5.2)가 쓴다. 위험 경로다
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

// 상수 시간 비교. 길이가 다르면 바로 false 라 길이는 드러날 수 있으나, 열쇠는 긴 무작위 문자열이라 길이는 비밀이 아니다.
// 열쇠가 설정되지 않은 배포에서는 늘 false.
export function keyMatches(
  given: string | null,
  expected: string | undefined,
): boolean {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Vercel Cron 은 프로젝트에 CRON_SECRET 이 있으면 `Authorization: Bearer <CRON_SECRET>` 를 붙인다.
// 정확히 "Bearer " 로 시작하고 뒤가 비어 있지 않을 때만 열쇠를 돌려준다(대소문자·다른 방식은 null).
export function bearerToken(header: string | null): string | null {
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length);
  return token === "" ? null : token;
}
