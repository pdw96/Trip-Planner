// 처리방침 판 목록. 새 판이 맨 앞. 지금 판은 until 이 null 인 맨 앞 하나뿐이다.
// 판을 더할 때: 앞 판의 until 을 새 판의 effective 로 바꾸고 새 판을 맨 앞에 둔다.
// effective 는 URL(/privacy/<effective>, 판마다 정적 폴더)에도 쓰이므로 리터럴 타입으로 남긴다.
export const PRIVACY_VERSIONS = [
  {
    effective: "2026-12-23",
    until: null,
    memberAccessLog: true,
    naverLocalSearch: true,
    appInquiry: true,
    // 시행 전에 더함(#287, 사용자 결정 2026-12-18). 이 판의 8번이 카카오를 적는다.
    kakaoMaps: true,
  },
  {
    effective: "2026-12-13",
    until: "2026-12-23",
    naverLocalSearch: true,
    appInquiry: true,
  },
  { effective: "2026-12-12", until: "2026-12-13", naverLocalSearch: true },
] as const satisfies readonly PrivacyVersionEntry[];

type PrivacyVersionEntry = {
  effective: string;
  until: string | null;
  // 이 판이 시행되는 동안 회원 접속기록을 수집한다. 수집하는 동안의 판은 모두 단다
  // (뒤 판이 표지를 빼면 접속 기록이 멈춘다. 탈퇴 기록은 그 뒤 93일 더 남긴다: memberWithdrawalRecordActiveIn).
  // 표지를 바꾸는 판의 PR 이 수집을 켜고 끈다.
  memberAccessLog?: true;
  // 이 판이 시행되는 동안 네이버 길찾기(#109)가 서버에서 네이버 지역 검색에 장소 이름표를 보낼 수 있다.
  // 이 판의 본문이 그 사실을 적는다. 뒤 판이 표지를 빼면 기능이 꺼진다(본문에서도 문단을 뺀다).
  naverLocalSearch?: true;
  // 이 판이 시행되는 동안 앱 안 문의(#144)를 받는다. 이 판의 본문이 문의 항목(앱에서 보낸 내용·고른 여행·답)을 적는다.
  // 뒤 판이 표지를 빼면 문의 보내기가 꺼진다(이미 받은 문의와 답 보기는 남는다).
  appInquiry?: true;
  // 이 판이 시행되는 동안 국내 여행(#287)을 쓸 수 있다: 여행 만들기의 종류 칸, 카카오 장소 검색 Route Handler
  // (서버가 카카오 로컬 검색에 검색어를 보낸다), 카카오 장소를 넣는 두 Action('가 볼 곳'·일정의 새 장소).
  // 카카오맵 링크는 이 표지와 상관없이 이미 있는 국내 여행에 보인다. 이 판의 본문이 그 사실을 적는다.
  // 뒤 판이 표지를 빼면 위 기능이 꺼진다(본문에서도 문단을 뺀다).
  kakaoMaps?: true;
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

// 시행일 이후만 켠다(memberAccessLogActiveIn 과 같은 규칙).
export function naverLocalSearchActiveIn(
  list: readonly PrivacyVersionEntry[],
  now: Date,
): boolean {
  const v = privacyVersionAtIn(list, now);
  return v.naverLocalSearch === true && v.effective <= kstDate(now);
}

// 시행일 이후만 켠다(memberAccessLogActiveIn 과 같은 규칙).
export function appInquiryActiveIn(
  list: readonly PrivacyVersionEntry[],
  now: Date,
): boolean {
  const v = privacyVersionAtIn(list, now);
  return v.appInquiry === true && v.effective <= kstDate(now);
}

// 시행일 이후만 켠다(memberAccessLogActiveIn 과 같은 규칙).
export function kakaoMapsActiveIn(
  list: readonly PrivacyVersionEntry[],
  now: Date,
): boolean {
  const v = privacyVersionAtIn(list, now);
  return v.kakaoMaps === true && v.effective <= kstDate(now);
}

// 접속 파일의 보관 기간(버킷 보존 정책·자동 삭제 93일, 설계 §5.5).
const MEMBER_ACCESS_RETENTION_DAYS = 93;

// "YYYY-MM-DD" 에 days 일을 더한 날짜(달력 날짜 계산이라 UTC 로 해도 같다).
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

// 탈퇴 기록(설계 §5.4: 탈퇴 파일이 "마지막 접속 뒤 3개월"을 채운다)을 남길 때면 true.
// 표지 판이 시행 중이거나, 표지 판의 시행이 끝난 날(until = 다음 판의 시행일, 한국 날짜) 뒤 93일이 아직 안 됐을 때.
// 그 판의 마지막 접속 파일은 until 전날 23:59 KST 쯤 쓰이고 93일 보관되므로 until + 93일 0시 KST 에는 모두 사라진다.
// 그래서 경계는 today < until + 93일(끝난 지 92일째까지 true, 93일째부터 false). 표지 판의 시행일 전에는
// 접속 파일이 아직 없으므로 false(시행 전의 대체 판은 세지 않는다).
export function memberWithdrawalRecordActiveIn(
  list: readonly PrivacyVersionEntry[],
  now: Date,
): boolean {
  const today = kstDate(now);
  return list.some(
    (v) =>
      v.memberAccessLog === true &&
      v.effective <= today &&
      (v.until === null ||
        today < addDays(v.until, MEMBER_ACCESS_RETENTION_DAYS)),
  );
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

export function memberWithdrawalRecordActive(now: Date): boolean {
  return memberWithdrawalRecordActiveIn(PRIVACY_VERSIONS, now);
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

export function naverLocalSearchActive(now: Date): boolean {
  return naverLocalSearchActiveIn(PRIVACY_VERSIONS, now);
}

export function appInquiryActive(now: Date): boolean {
  return appInquiryActiveIn(PRIVACY_VERSIONS, now);
}

export function kakaoMapsActive(now: Date = new Date()): boolean {
  return kakaoMapsActiveIn(PRIVACY_VERSIONS, now);
}
