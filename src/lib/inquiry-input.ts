// 앱 안 문의(#144)의 입력 검사와 운영자 판정. node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export const INQUIRY_BODY_MAX = 2000;
export const INQUIRY_ANSWER_MAX = 4000;
// 답을 기다리는 문의를 한 사람이 이만큼까지 둘 수 있다(장난·실수로 쌓이는 것을 막는다).
export const INQUIRY_OPEN_LIMIT = 5;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 앞뒤 공백을 지운 글. 비었거나 max 를 넘거나 문자열이 아니면 null.
// 글자 수는 DB 의 char_length 와 같게 코드 포인트로 센다.
export function parseText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const length = [...text].length;
  if (length === 0 || length > max) return null;
  return text;
}

// 고른 여행: "" 또는 없음 = 여행과 상관없음(null), uuid 면 그 값, 그 밖은 틀린 값(false).
export function parseTripChoice(value: unknown): string | null | false {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) return false;
  return value.toLowerCase();
}

// 운영자 = OPERATOR_EMAIL 과 같은 이메일로 로그인한 사람(대소문자·앞뒤 공백 무시). 설정이 없으면 아무도 아니다.
export function isOperatorEmail(
  email: string | null | undefined,
  configured: string | undefined,
): boolean {
  const want = configured?.trim().toLowerCase();
  if (!want || !email) return false;
  return email.trim().toLowerCase() === want;
}
