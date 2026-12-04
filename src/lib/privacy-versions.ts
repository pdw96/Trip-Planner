// 처리방침 판 목록. 새 판이 맨 앞. 지금 판은 until 이 null 인 맨 앞 하나뿐이다.
// 판을 더할 때: 앞 판의 until 을 새 판의 effective 로 바꾸고 새 판을 맨 앞에 둔다.
// effective 는 URL(/privacy/<effective>, 판마다 정적 폴더)에도 쓰이므로 리터럴 타입으로 남긴다.
export const PRIVACY_VERSIONS = [
  { effective: "2026-12-12", until: null },
] as const satisfies readonly {
  effective: string;
  until: string | null;
}[];

export type PrivacyEffective = (typeof PRIVACY_VERSIONS)[number]["effective"];

export function currentPrivacyVersion(): {
  effective: PrivacyEffective;
  until: null;
} {
  const [current] = PRIVACY_VERSIONS;
  return { effective: current.effective, until: null };
}

// 정규식·파싱 없이 목록의 시행일과 정확히 같은 값만 찾는다(경로 값이 그대로 들어오므로).
export function findPrivacyVersion(
  date: string,
): { effective: PrivacyEffective; until: string | null } | null {
  const found = PRIVACY_VERSIONS.find((v) => v.effective === date);
  return found ? { effective: found.effective, until: found.until } : null;
}
