// 초대 미리보기(getInvitePreviewAction)가 쓰는 안내 문구. "use server" 파일은 async 함수만 내보낼 수 있어 따로 둔다.

// 전에 떼어 낸 기록이 있을 때의 안내(#103). 한 번에 가장 최근 기록 하나만 붙으므로 "모두"라고 쓰지 않는다.
export function reattachNotice(preview: {
  reattach: boolean;
  blocked: boolean;
}): string | null {
  const lead = "전에 이 여행에서 떼어 낸 기록이 있어요.";
  if (preview.reattach) {
    const base = `${lead} 참여하면 내 일정과 내 돈이 원래 자리로 돌아가고, 떼어 낸 기록은 목록에서 없어져요.`;
    return preview.blocked ? `${base} 통화가 바뀐 기록은 따로 남아요.` : base;
  }
  if (preview.blocked) {
    return `${lead} 그 사이 예산 통화가 바뀌어 기록은 다시 붙지 않고 내 여행 목록에 따로 남아요.`;
  }
  return null;
}
