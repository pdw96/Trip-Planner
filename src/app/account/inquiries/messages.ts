// 앱 안 문의(#144) 화면 문구. ("use server" 파일은 상수를 내보낼 수 없어 따로 둔다.)
import {
  INQUIRY_ANSWER_MAX,
  INQUIRY_BODY_MAX,
  INQUIRY_OPEN_LIMIT,
} from "@/lib/inquiry-input";

export const INQUIRY_BODY_INVALID = `내용을 1~${INQUIRY_BODY_MAX}자로 적어 주세요.`;
export const INQUIRY_TRIP_NOT_FOUND =
  "고른 여행을 찾을 수 없어요. 다시 골라 주세요.";
export const INQUIRY_OPEN_LIMIT_REACHED = `답을 기다리는 문의가 ${INQUIRY_OPEN_LIMIT}개예요. 답을 받은 뒤 보내 주세요.`;
export const INQUIRY_SEND_FAILED =
  "문의를 보내지 못했어요. 잠시 후 다시 시도해 주세요.";
// 보내기가 결과 없이 끊겼을 때(#339). 서버가 받은 뒤 응답만 끊겼을 수 있다.
export const INQUIRY_SEND_UNSURE =
  "문의를 보내지 못했을 수 있어요. 다시 보낸 뒤 두 개가 보이면 하나를 지워 주세요.";
export const INQUIRY_DELETE_FAILED =
  "문의를 지우지 못했어요. 잠시 후 다시 시도해 주세요.";
export const INQUIRY_ANSWER_INVALID = `답을 1~${INQUIRY_ANSWER_MAX}자로 적어 주세요.`;
export const INQUIRY_ALREADY_ANSWERED =
  "이미 답했거나 회원이 지운 문의예요. 새로 고쳐 확인해 주세요.";
export const INQUIRY_ANSWER_FAILED =
  "답을 보내지 못했어요. 잠시 후 다시 시도해 주세요.";
