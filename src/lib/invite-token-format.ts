// 초대 비밀값 형식 검사(#149). 클라이언트 번들에도 들어가므로 node:crypto 를 import 하지 않는다.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// 쿼리 전에 형식이 틀린 값을 거른다.
export function isInviteToken(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}

// location.hash 값("#…" 또는 "")에서 비밀값을 꺼낸다. 자르거나 고치지 않고, 형식이 맞지 않으면 null.
export function parseInviteHash(hash: string): string | null {
  if (!hash.startsWith("#")) return null;
  const token = hash.slice(1);
  return isInviteToken(token) ? token : null;
}

// 초대 링크 경로. 비밀값은 해시에 둬서 서버 로그·Referer 에 남지 않게 한다.
export function inviteLinkPath(token: string): string {
  return `/invite#${token}`;
}
