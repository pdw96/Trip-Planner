// 회원 탈퇴(#141) 본인 확인: 마지막 Google 로그인(세션 만든 시각)이 하루 안이어야 탈퇴할 수 있다.
// 기준은 Better Auth session.freshAge 기본값과 같다(같거나 넘으면 만료). 순수 모듈이라 다른 모듈을 import 하지 않는다.

export const FRESH_SIGN_IN_SECONDS = 86400;

export function isFreshSignIn(signedInAt: Date, now: Date): boolean {
  return now.getTime() - signedInAt.getTime() < FRESH_SIGN_IN_SECONDS * 1000;
}

// 탈퇴 화면에서 여행마다 고른 넘겨받을 사람(#104 설계 §5.6). 양식 필드 `heir:<여행 id>` = 고른 사람의 user id.
// 필드별로 형식만 본다(여행 id 는 uuid, user id 는 Better Auth id 라 길이만). 그 여행의 주인이 탈퇴자인지, 고른 사람이
// 지금 멤버인지는 DB 가 본다(heirChoicesValid). 하나라도 틀리면 null — 일부만 골라 쓰지 않는다.
export const MAX_HEIR_CHOICES = 500;

const HEIR_FIELD = "heir:";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HeirChoice = { tripId: string; userId: string };

export function parseHeirChoices(
  entries: Iterable<[string, unknown]>,
): HeirChoice[] | null {
  const choices: HeirChoice[] = [];
  const seen = new Set<string>();
  for (const [key, value] of entries) {
    if (!key.startsWith(HEIR_FIELD)) continue;
    const tripId = key.slice(HEIR_FIELD.length).toLowerCase();
    if (!UUID_PATTERN.test(tripId) || seen.has(tripId)) return null;
    if (typeof value !== "string" || value.length < 1 || value.length > 200) {
      return null;
    }
    seen.add(tripId);
    choices.push({ tripId, userId: value });
    if (choices.length > MAX_HEIR_CHOICES) return null;
  }
  return choices;
}
