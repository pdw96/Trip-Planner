// 회원 탈퇴(#141) 본인 확인: 마지막 Google 로그인(세션 만든 시각)이 하루 안이어야 탈퇴할 수 있다.
// 기준은 Better Auth session.freshAge 기본값과 같다(같거나 넘으면 만료). 순수 모듈이라 다른 모듈을 import 하지 않는다.

export const FRESH_SIGN_IN_SECONDS = 86400;

export function isFreshSignIn(signedInAt: Date, now: Date): boolean {
  return now.getTime() - signedInAt.getTime() < FRESH_SIGN_IN_SECONDS * 1000;
}
