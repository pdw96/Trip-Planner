"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/app/ui/styles";
import { nextRoleNotice } from "@/lib/role-notice";

// 화면을 연 사이 권한이 고치기 → 보기만으로 바뀌면 띄우는 알림(#279).
// 그 뒤 누른 모두의 것 저장은 서버가 막고(찾을 수 없음), Next 가 다시 그린 화면에서는 그 양식이 사라져
// 아무 말 없이 닫힌다. 다시 그린 화면의 canEdit 이 앞과 달라진 것으로 알아채, 닫을 때까지 남긴다.
// popover(맨 위 층)라 예산 시트 <dialog> 가 열려 있어도 그 위에 보인다(시트를 닫아야 [닫기]를 누를 수 있다).
export function RoleChangeNotice({ canEdit }: { canEdit: boolean }) {
  const [state, setState] = useState({ canEdit, shown: false });
  // 앞 화면의 권한과 비교한다(렌더 중 상태 고치기, React 의 '앞 렌더의 값 저장' 방식).
  const next = nextRoleNotice(state, canEdit);
  if (next !== state) setState(next);
  const ref = useRef<HTMLDivElement>(null);
  const shown = state.shown;

  // 알림이 보이는 동안만 맨 위 층에 올린다. popover 를 모르는 브라우저(iOS 16 이하 등)는 fixed 그대로 보인다.
  // 화면을 떠나면(Activity 가 숨김) 내린다.
  useEffect(() => {
    const el = ref.current;
    if (!shown || !el || typeof el.showPopover !== "function") return;
    el.showPopover();
    return () => {
      if (el.isConnected && el.matches(":popover-open")) el.hidePopover();
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      ref={ref}
      popover="manual"
      className="fixed inset-x-4 top-auto bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 mx-auto my-0 h-auto w-auto max-w-[40rem] rounded-[14px] border border-rule bg-background p-0 text-foreground shadow-lg"
    >
      <div
        role="alert"
        className="flex items-start gap-3 rounded-[14px] bg-warn-surface px-4 py-3"
      >
        <p className="min-w-0 flex-1 text-sm break-words">
          권한이 &lsquo;보기만&rsquo;으로 바뀌었어요. 방금 모두의
          일정·장소·예산을 고쳤다면 저장되지 않았어요.
        </p>
        <button
          type="button"
          onClick={() => setState((current) => ({ ...current, shown: false }))}
          className={buttonClass("quiet", "small")}
        >
          닫기
        </button>
      </div>
    </div>
  );
}
