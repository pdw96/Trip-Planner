// 처리방침 판 목록. 새 판이 맨 앞. 지금 판은 until 이 null 인 맨 앞 하나뿐이다.
// 판을 더할 때: 앞 판의 until 을 새 판의 effective 로 바꾸고 새 판을 맨 앞에 둔다.
// effective 는 URL(/privacy/<effective>, 판마다 정적 폴더)에도 쓰이므로 리터럴 타입으로 남긴다.
export const PRIVACY_VERSIONS = [
  { effective: "2026-12-12", until: null },
] as const satisfies readonly PrivacyVersionEntry[];

type PrivacyVersionEntry = {
  effective: string;
  until: string | null;
  // 이 판이 시행되는 동안 회원 접속기록을 수집한다. 수집하는 동안의 판은 모두 단다
  // (뒤 판이 표지를 빼면 수집이 멈춘다). 표지를 바꾸는 판의 PR 이 수집을 켜고 끈다.
  memberAccessLog?: true;
};

export type PrivacyEffective = (typeof PRIVACY_VERSIONS)[number]["effective"];

// 한국 시간(UTC+9) 날짜 "YYYY-MM-DD". 시행일은 한국 날짜 기준이다.
export function kstDate(now: Date): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// 아래 *In 함수는 목록을 인자로 받는 시험용 내보내기다. 날짜 비교는 고정 형식이라 문자열 비교.
export function privacyVersionAtIn<T extends PrivacyVersionEntry>(
  list: readonly T[],
  now: Date,
): T {
  const today = kstDate(now);
  return list.find((v) => v.effective <= today) ?? list[list.length - 1];
}

export function upcomingPrivacyVersionIn<T extends PrivacyVersionEntry>(
  list: readonly T[],
  now: Date,
): T | null {
  const today = kstDate(now);
  // 시행 중인 판(privacyVersionAtIn)보다 앞선 판만 "예정"이다. 첫 판의 시행일 전에는 첫 판이
  // 시행 중인 판으로 쓰이므로(보여 줄 판이 그것뿐) 예정 판으로 또 세지 않는다.
  const inForce = privacyVersionAtIn(list, now);
  // 가장 가까운 예정 판 = 시행일이 가장 작은 판.
  let nearest: T | null = null;
  for (const v of list) {
    if (v.effective > today && v.effective > inForce.effective) {
      if (nearest === null || v.effective < nearest.effective) nearest = v;
    }
  }
  return nearest;
}

// 시행일 이후만 수집한다: 아직 시행 중인 판이 없을 때의 대체 판(가장 오래된 판)은 수집하지 않는다.
export function memberAccessLogActiveIn(
  list: readonly PrivacyVersionEntry[],
  now: Date,
): boolean {
  const v = privacyVersionAtIn(list, now);
  return v.memberAccessLog === true && v.effective <= kstDate(now);
}

// 지난 판 = 다음 판이 이미 시행된 판. 공지 기간(until 이 미래)의 시행 중인 판은 지난 판이 아니다.
export function isPastVersion(
  v: { until: string | null },
  today: string,
): boolean {
  return v.until !== null && v.until <= today;
}

export function previousPrivacyVersionsIn<T extends PrivacyVersionEntry>(
  list: readonly T[],
  today: string,
): T[] {
  return list.filter((v) => isPastVersion(v, today));
}

// 시행 중인 판보다 앞선, 아직 시행 전인 판이면 true.
export function isUpcomingVersionIn(
  list: readonly PrivacyVersionEntry[],
  effective: string,
  now: Date,
): boolean {
  return (
    effective > kstDate(now) &&
    effective > privacyVersionAtIn(list, now).effective
  );
}

// 지금(now) 시행 중인 판.
export function privacyVersionAt(now: Date): {
  effective: PrivacyEffective;
  until: string | null;
} {
  const v = privacyVersionAtIn(PRIVACY_VERSIONS, now);
  return { effective: v.effective, until: v.until };
}

// 아직 시행 전인 판(있으면 시행일이 가장 가까운 하나).
export function upcomingPrivacyVersion(
  now: Date,
): { effective: PrivacyEffective } | null {
  const v = upcomingPrivacyVersionIn(PRIVACY_VERSIONS, now);
  return v ? { effective: v.effective } : null;
}

export function memberAccessLogActive(now: Date): boolean {
  return memberAccessLogActiveIn(PRIVACY_VERSIONS, now);
}

// 정규식·파싱 없이 목록의 시행일과 정확히 같은 값만 찾는다(경로 값이 그대로 들어오므로).
export function findPrivacyVersion(
  date: string,
): { effective: PrivacyEffective; until: string | null } | null {
  const found = PRIVACY_VERSIONS.find((v) => v.effective === date);
  return found ? { effective: found.effective, until: found.until } : null;
}

export function isUpcomingPrivacyVersion(
  effective: string,
  now: Date,
): boolean {
  return isUpcomingVersionIn(PRIVACY_VERSIONS, effective, now);
}
