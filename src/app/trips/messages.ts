// 여행 화면들이 같이 쓰는 사용자 문구. ("use server" 파일은 상수를 내보낼 수 없어 따로 둔다.)

export const SAVE_FAILED = "저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

// 넣기(새 일정·지출·여행)가 결과 없이 끊겼을 때(#337). 서버가 저장한 뒤 응답만 끊겼을 수 있어 두 번 들어갈 수 있음을 알린다.
export const ADD_FAILED =
  "저장하지 못했을 수 있어요. 다시 저장한 뒤 두 개가 보이면 하나를 지워 주세요.";

// 한 번만 되는 일(주인 넘기기·내보내기·나가기·여행 삭제)이 결과 없이 끊겼을 때(#337). 이미 됐는데 다시 누르면 찾을 수 없음이 된다.
export const OUTCOME_UNKNOWN =
  "됐는지 확인하지 못했어요. 화면을 새로 고쳐 확인해 주세요.";

export const DELETE_FAILED = "삭제하지 못했어요. 잠시 후 다시 시도해 주세요.";

export const APP_UPDATED =
  "앱이 새로 바뀌어 저장하지 못했어요. 화면을 새로 고친 뒤 다시 해 주세요.";

export const PLACE_DUPLICATE = "이미 목록에 있는 장소예요.";

export const PLACE_NOT_FOUND = "장소를 찾지 못했어요. 다시 검색해 주세요.";

export const PLACE_LIMIT = "장소는 한 여행에 100개까지 넣을 수 있어요.";

export const REGION_INVALID = "지역을 다시 골라 주세요.";

// 자동 지역 한 번에 확인(#109): 누르는 사이 지역이 바뀌어 아무것도 확인하지 못했을 때.
export const REGION_CHANGED = "그사이 지역이 바뀌었어요. 다시 확인해 주세요.";

export const PLACE_SEARCH_UNAVAILABLE =
  "지금은 장소를 검색할 수 없어요. 직접 적거나 잠시 뒤 다시 해 주세요.";

// --- 잔뼈(내 일정)의 같이 갈 사람 (#104) ---

export const PEOPLE_INVALID = "같이 갈 사람을 다시 골라 주세요.";

export const PEOPLE_SAVE_FAILED =
  "일정은 저장했지만 같이 갈 사람은 저장하지 못했어요. 다시 저장해 주세요.";

export const ORDER_SAVE_FAILED = "순서를 저장하지 못했어요. 다시 해 주세요.";

export const ORDER_TIME_RULE = "시각 순서대로만 옮길 수 있어요";

// --- 예산 (#14) ---

export const BUDGET_CURRENCY_LOCKED =
  "이미 적은 금액이 있어 통화를 바꿀 수 없어요.";

export const BUDGET_ITEM_LIMIT = "항목은 한 여행에 300개까지 넣을 수 있어요.";

export const MONEY_SAVE_FAILED = "일정은 저장했지만 금액은 저장하지 못했어요.";

export const BUDGET_NOT_SET = "예산을 먼저 정해 주세요.";

export const PERSONAL_BUDGET_SAVE_FAILED =
  "설정은 저장했지만 내 예산은 저장하지 못했어요. 다시 저장해 주세요.";

export const BUDGET_CURRENCY_CHANGED =
  "그 사이 예산 통화가 바뀌었어요. 양식을 닫았다가 다시 열어 주세요.";

// --- 공유 (#15) ---

export const INVITE_INVALID =
  "초대 링크가 만료됐거나 잘못됐어요. 여행을 만든 분께 새 링크를 받아 주세요.";

// 요청이 결과 없이 끊겼을 때(#337). 서버가 바꿨는지 알 수 없다.
export const INVITE_CREATE_UNSURE =
  "초대 링크가 바뀌었을 수 있어요. 새 링크를 만들어서 보내 주세요.";

export const INVITE_OFF_UNSURE =
  "초대 링크를 끄지 못했을 수 있어요. 다시 꺼 주세요.";

export const MEMBER_LIMIT = "함께하는 사람이 너무 많아요(20명까지).";

export const INVITE_LOAD_FAILED =
  "초대를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
