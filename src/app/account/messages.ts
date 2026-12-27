// 내 정보·회원 탈퇴(#141) 화면 문구. ("use server" 파일은 상수를 내보낼 수 없어 따로 둔다.)

export const ACCOUNT_CONFIRM_REQUIRED = "위 내용을 확인했어요에 체크해 주세요.";

export const ACCOUNT_REAUTH_REQUIRED =
  "본인 확인을 위해 Google 로 다시 로그인해 주세요.";

export const ACCOUNT_DELETE_FAILED =
  "탈퇴하지 못했어요. 잠시 후 다시 시도해 주세요.";

// 탈퇴 요청이 결과 없이 끊겼을 때(#339). 이미 탈퇴됐으면 탈퇴 화면이 로그인 화면으로 보낸다.
export const ACCOUNT_DELETE_UNSURE =
  "탈퇴됐는지 확인하지 못했어요. 화면을 새로 고쳐 주세요. 로그인 화면이 나오면 탈퇴된 거예요.";

export const ACCOUNT_DELETED_NOTICE =
  "탈퇴했어요. 그동안 이용해 주셔서 고마워요.";

export const ACCOUNT_KEPT_NOTICE =
  "함께 가는 여행에 넣은 장소·모두 일정·모임 지출, 넘어가는 여행의 제목·메모는 남은 사람을 위해 남아요. 내 이름은 붙어 있지 않아요.";

// 탈퇴 화면에서 고른 넘겨받을 사람이 그 사이에 여행에서 나갔을 때(#104 설계 §5.6). 아무것도 지우지 않고 돌려보낸다.
export const ACCOUNT_HEIR_LEFT =
  "넘겨받을 사람이 여행에서 나갔어요. 다시 골라 주세요.";
