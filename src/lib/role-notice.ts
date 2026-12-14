// 여행 화면을 연 사이 권한이 고치기 → 보기만으로 바뀐 것을 알아채는 상태(#279).
// 권한이 바뀐 뒤 누른 모두의 것 저장은 서버가 찾을 수 없음으로 막고, Next 가 다시 그린 화면에서는
// 그 양식이 사라져 실패를 보일 곳이 없다. 다시 그린 화면의 canEdit 이 앞 화면과 달라진 것으로 알린다.
// 단위 시험(npm test)이 읽는 순수 모듈이라 다른 모듈을 import 하지 않는다.

export type RoleNoticeState = {
  // 앞 화면을 그린 때의 권한.
  canEdit: boolean;
  // 알림을 보이는 중인가.
  shown: boolean;
};

// 새로 그린 화면의 권한으로 다음 상태를 낸다. 바뀐 것이 없으면 같은 객체를 돌려준다.
export function nextRoleNotice(
  state: RoleNoticeState,
  canEdit: boolean,
): RoleNoticeState {
  if (state.canEdit === canEdit) return state;
  // 고치기 → 보기만이면 켜고, 다시 고치기가 되면 끈다.
  return { canEdit, shown: !canEdit };
}
