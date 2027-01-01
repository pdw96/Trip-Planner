"use client";

import { useRef, useState } from "react";
import type { BudgetStartValues } from "@/lib/budget";
import type { TripDay } from "@/lib/schedule";
import { BudgetDock, BudgetSetupDock } from "./budget-dock";
import type { SheetRequest } from "./budget-sheet";
import type { PanelBudget } from "./map-types";
import { onDemand } from "./on-demand";
import { useSavedView } from "./saved-view";

const BudgetSheet = onDemand(
  () => import("./budget-sheet").then((m) => m.BudgetSheet),
  "예산",
);

// 아래 예산 줄과 예산 시트(#97 설계). 예산은 시트에서만 본다(맨 아래 예산 칸 없음).
// wrapper 없이 fragment 로 그린다: 줄(sticky bottom)이 article 의 직계 자식이어야 article 끝까지 따라온다.
export function BudgetArea({
  tripId,
  budget: initialBudget,
  isOwner,
  startValues,
  days,
  today,
  mineOnly,
  record,
}: {
  tripId: string;
  budget: PanelBudget;
  // 여행 주인인지(예산이 없을 때 설정 양식의 방식 고르기). 예산이 있으면 budget.config.isOwner 와 같다.
  isOwner: boolean;
  // 예산을 처음 정할 때의 현지 통화·환율 처음 값(#100). 예산이 있으면 null.
  startValues: Promise<BudgetStartValues | null> | null;
  days: TripDay[];
  // 여행 중이면 오늘, 아니면 null.
  today: string | null;
  // 모두의 것을 고칠 수 없음(= !trip.canEdit, 떼어 낸 기록 #103 또는 보기만 #104): 예산 설정·모임 쪽은 보기만,
  // 내 돈·내 예산만 쓴다.
  mineOnly: boolean;
  // 떼어 낸 기록(#103). 예산 설정이 없을 때 줄을 그릴지만 가른다.
  record: boolean;
}) {
  const { data } = useSavedView();
  const budget = data ? data.budget : initialBudget;
  const [request, setRequest] = useState<SheetRequest | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  // 닫아도 줄지 않는 번호(시트가 열 때마다 안의 카드를 새로 만든다).
  const openCount = useRef(0);
  const open = (mode: SheetRequest["mode"]) => {
    openCount.current += 1;
    setRequest({ mode, id: openCount.current });
  };

  // 기록에 예산 설정이 없으면 정할 수 없으므로(설정은 사본) 줄도 시트도 그리지 않는다.
  if (record && !budget) return null;
  // 보기만(#104)도 예산 설정을 정할 수 없다(서버도 막는다). 내 돈을 적으려면 통화가 있어야 하니 그 자리에 안내만.
  if (mineOnly && !budget) {
    return (
      <p className="text-sm text-sub">
        주인이나 고치기인 사람이 예산 통화를 먼저 정해야 내 돈을 적을 수 있어요.
      </p>
    );
  }

  return (
    <>
      {budget ? (
        <BudgetDock
          tripId={tripId}
          budget={budget}
          days={days}
          today={today}
          mineOnly={mineOnly}
          onPrepare={BudgetSheet.preload}
          onOpen={() => open("view")}
          openerRef={openerRef}
        />
      ) : (
        <BudgetSetupDock
          onPrepare={BudgetSheet.preload}
          onOpen={() => open("settings")}
        />
      )}
      {request && (
        <BudgetSheet
          tripId={tripId}
          budget={budget}
          isOwner={isOwner}
          startValues={startValues}
          days={days}
          mineOnly={mineOnly}
          request={request}
          onClose={() => {
            setRequest(null);
            // "예산 정하기" 로 열어 예산을 정했으면 연 버튼이 사라져 브라우저가 초점을 돌려줄 곳이 없다.
            if (document.activeElement === document.body)
              openerRef.current?.focus();
          }}
        />
      )}
    </>
  );
}
