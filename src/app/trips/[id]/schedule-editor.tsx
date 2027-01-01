"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { buttonClass, errorTextClass, fieldClass } from "@/app/ui/styles";
import { type ActualMoney, formatMoney, type Money } from "@/lib/budget";
import {
  type BudgetMode,
  defaultSideFor,
  itemSides,
  type Side,
} from "@/lib/budget-wallets";
import { kakaoPlaceUrl, kakaoSearchUrl } from "@/lib/kakao-local";
import {
  type NaverRule,
  naverPlaceUrl,
  naverSearchUrl,
  opensNaver,
  placeUrl,
} from "@/lib/leg-display";
import { mapsSearchUrl } from "@/lib/schedule";
import {
  EMPTY_SCHEDULE_FIELDS,
  type ScheduleFormState,
} from "@/lib/schedule-input";
import { placeSearchAvailable } from "@/lib/trip-kind";
import { failureText, keepOnFailure } from "../action-failure";
import { FormAlert } from "../form-alert";
import { ADD_FAILED, DELETE_FAILED, SAVE_FAILED } from "../messages";
import {
  createScheduleItemAction,
  deleteScheduleItemAction,
  leaveScheduleItemAction,
  setScheduleItemMineMoneyAction,
  updateScheduleItemAction,
} from "../schedule-actions";
import { SideSwitch } from "./budget-controls";
import type { PlaceOption } from "./map-types";
import {
  actualDetailValues,
  amountFieldValues,
  type BudgetCurrencies,
  currencyLabel,
} from "./money-fields";
import { onDemand } from "./on-demand";
import { usePlaceProvider } from "./place-provider";
import { useSavedView } from "./saved-view";
import type { DateOption, PersonOption, WhoOption } from "./schedule-item-form";
import { useSelectedDay } from "./selected-day";

const ScheduleItemForm = onDemand(
  () => import("./schedule-item-form").then((m) => m.ScheduleItemForm),
  "일정 양식",
);
const ScheduleMoneyForm = onDemand(
  () => import("./schedule-item-form").then((m) => m.ScheduleMoneyForm),
  "금액 양식",
);

export type { DateOption, PersonOption };

// time 은 화면용 "HH:MM"(없으면 "").
export type RowItem = {
  id: string;
  date: string;
  time: string;
  // 장소가 있으면 null 일 수 있다. 그때는 place 글자를 제목 자리에 보인다.
  title: string | null;
  place: string | null;
  placeId: string | null;
  // 잔뼈 장소의 Google Place ID(#104 §5.7, 잔뼈 칸에 적힌 값). 척추는 늘 null(장소는 placeId 로 잇는다).
  placeGoogleId: string | null;
  // 잔뼈 장소의 카카오 장소 id(#287). placeGoogleId 와 함께 있지 않다. 척추는 늘 null.
  placeKakaoId: string | null;
  memo: string | null;
  done: boolean;
  // 척추면 null, 잔뼈면 주인·더해진 사람(#104 §5.10).
  bone: RowBone | null;
  // 예산 금액(#14, #89). 일정 줄에는 보이지 않고 양식·체크칸에서만 쓴다. 쪽마다 그 일정의 행이 없으면 null.
  money: { shared: RowMoney | null; mine: RowMoney | null };
};

// 잔뼈(#104): 주인(만든 사람)과 더해진 사람. 이름만(이메일 없음). mine = 내가 주인(고치기·지우기·완료·사람 더하기).
// 주인이 아니면 더해진 사람이다(볼 수 있는 잔뼈 = 내 것 또는 내가 더해진 것): 내 돈과 빠지기만.
// people 은 주인을 뺀 더해진 사람(나를 포함할 수 있다).
export type RowBone = {
  ownerId: string;
  ownerLabel: string;
  people: PersonOption[];
  mine: boolean;
};

// 넣기 양식의 "누구"(#104 §5.4): 모두의 일정 / 내 일정. 고치기에서는 바꾸지 않는다(칸 없음).
const WHO_OPTIONS: WhoOption[] = [
  { value: "all", label: "모두의 일정" },
  { value: "mine", label: "내 일정" },
];

// 잔뼈 줄의 사람 이름표(§5.10). 이름 뒤에 조사를 붙이지 않는다.
function boneLabel(bone: RowBone): string {
  if (!bone.mine) return `만든 사람: ${bone.ownerLabel}`;
  if (bone.people.length === 0) return "나";
  return `나 · 함께: ${bone.people.map((person) => person.label).join(", ")}`;
}

export type RowMoney = { estimate: Money | null; actual: ActualMoney | null };

// 예산 설정의 두 통화와 적을 때의 방식(#14, #89, entryMode #368).
export type EditorBudget = BudgetCurrencies & { mode: BudgetMode };

// 그 일정에서 금액 칸을 보일 쪽(#89 §5.7): 방식의 쪽 + 그 일정에 행이 남아 있는 쪽. 잔뼈는 내 돈만(#104).
function rowSides(budget: EditorBudget, item: RowItem): Side[] {
  return itemSides(budget.mode, item.bone !== null, {
    shared: item.money.shared !== null,
    mine: item.money.mine !== null,
  });
}

// 내 돈 쪽만: 떼어 낸 기록(#103)의 금액 칸, 줄의 내 돈 실제 칸(#104). 모임 쪽 쓰기는 서버가 막는다.
const MINE_SIDES: Side[] = ["mine"];

const ERROR_VISIBLE_MS = 4000;

// 노선 줄 칸: 시각 | 레일·역 | 내용 | 손잡이. 이동 줄·일정 추가 줄도 같은 칸을 쓴다(schedule-day-items).
export const ROW_GRID =
  "grid grid-cols-[3.25rem_2.5rem_minmax(0,1fr)_2.5rem] items-start gap-x-2";
// 레일 토막. 색은 날 묶음이 물려준 --line(노선 색, 기간 밖은 회색).
export const RAIL = "absolute left-1/2 w-1.5 -translate-x-1/2 bg-(--line)";

// 입력칸은 화면 전체에서 하나만 열린다. 키: "add:<날짜>", "edit:<일정 id>", "actual:<일정 id>"(완료를 켜면 여는 실제 지출 칸),
// "mine-actual:<일정 id>"(완료를 누를 수 없는 줄에서 여는 내 돈 실제 칸, #104 §5.6),
// "money:<일정 id>"(내 돈 양식: 기록의 모두 일정 사본 #103, 남이 더해 준 잔뼈 #104).
// places: 이 여행의 장소(숙소 먼저). 양식의 장소 고르기와 이어진 장소의 링크에 쓴다.
// searchEnabled: 장소 칸에서 검색을 보일지. Google 은 브라우저 키가 있을 때(#35), 카카오(국내 여행 #287)는 카카오 기능이
// 켜졌을 때(placeSearchAvailable). 떼어 낸 기록(#103)은 어느 쪽이든 끈다. 끄면 장소 고르기와 직접 적기만.
// budget: 예산 설정의 두 통화(#14). 없으면 null(금액 칸 대신 안내).
type OpenState = {
  openKey: string | null;
  setOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  places: PlaceOption[];
  searchEnabled: boolean;
  budget: EditorBudget | null;
  // 잔뼈 "같이 갈 사람" 칸에 보일 여행 사람(나 빼고, 이름만, #104). 없으면 칸을 그리지 않는다.
  companions: PersonOption[];
  // 장소마다 네이버 지도로 열지(#36, #134).
  naverMap: NaverRule;
  // 모두 일정(척추)을 고칠 수 없음(= !trip.canEdit: 기록 #103, 보기만 #104). 척추는 보기만(내 돈만 적는다, 끌어 옮기기·완료 없음),
  // 새 일정은 내 일정(잔뼈)만, 금액은 내 돈 쪽만(서버가 같은 규칙으로 막는다). 보기만은 잔뼈 장소를 Google 로 고른다.
  spineReadOnly: boolean;
  // 고른 날을 보다가 일정의 날짜를 옮기면 그 날 목록 아래에 잠깐 보이는 안내(#53 §5.4.1). MovedNotice 가 그린다.
  moved: Moved | null;
  setMoved: React.Dispatch<React.SetStateAction<Moved | null>>;
};

// from: 떠난 날. 기간 밖이면 null(그 날짜 묶음은 마지막 일정이 떠나면 사라져 안내를 둘 수 없다).
// failed: 일정은 옮겼지만 금액·같이 갈 사람은 저장하지 못함(#337). 놓치지 않게 닫거나, 그 일정을 다시 저장하거나 지울 때까지 남긴다.
type Moved = {
  itemId: string;
  from: string | null;
  text: string;
  failed: boolean;
};

const OpenContext = createContext<OpenState | null>(null);

function useOpen(): OpenState {
  const value = use(OpenContext);
  if (!value) throw new Error("ScheduleEditorProvider 안에서만 쓸 수 있어요.");
  return value;
}

// Next 는 지나온 화면을 숨겨 보관(Activity)하므로, 화면을 떠날 때 열린 입력칸을 닫는다.
// (그대로 두면 다음 방문에 쓰다 만 입력칸이나 지난 오류 문구가 남는다.)
export function ScheduleEditorProvider({
  places,
  budget: initialBudget,
  companions,
  naverMap,
  record,
  spineReadOnly,
  children,
}: {
  places: PlaceOption[];
  budget: EditorBudget | null;
  companions: PersonOption[];
  naverMap: NaverRule;
  // 떼어 낸 기록(#103): 장소는 Google 검색 없이 이 기록의 장소 고르기와 직접 적기만(서버가 같은 규칙으로 막는다).
  record: boolean;
  spineReadOnly: boolean;
  children: React.ReactNode;
}) {
  const { data } = useSavedView();
  const config = data?.budget?.config;
  const budget = data
    ? config
      ? {
          currency: config.currency,
          localCurrency: config.localCurrency,
          mode: config.entryMode,
        }
      : null
    : initialBudget;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [moved, setMoved] = useState<OpenState["moved"]>(null);
  useLayoutEffect(() => () => setOpenKey(null), []);
  const { provider, kakaoSearch, googleKey } = usePlaceProvider();

  const body = (
    <OpenContext
      value={{
        openKey,
        setOpenKey,
        places,
        searchEnabled:
          placeSearchAvailable(provider, {
            kakaoSearch,
            googleKey: googleKey !== null,
          }) && !record,
        budget,
        companions,
        naverMap,
        spineReadOnly,
        moved,
        setMoved,
      }}
    >
      {children}
    </OpenContext>
  );
  return body;
}

// 장소마다 네이버 지도로 열지 정하는 규칙(#36, #134).
export function useNaverMap(): NaverRule {
  return useOpen().naverMap;
}

const MOVED_VISIBLE_MS = 4000;

// 이 날(null 이면 기간 밖)에서 다른 날로 옮긴 일정의 안내. 잠깐만 보이고, 저장하지 못한 것이 있으면 남는다.
export function MovedNotice({ from }: { from: string | null }) {
  const { moved, setMoved } = useOpen();
  const mine = moved?.from === from ? moved : null;
  useEffect(() => {
    if (!mine || mine.failed) return;
    const timer = setTimeout(() => setMoved(null), MOVED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [mine, setMoved]);
  if (!mine) return null;
  if (!mine.failed) {
    return <output className="block text-sm text-sub">{mine.text}</output>;
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <FormAlert message={mine.text} result={mine} />
      <button
        type="button"
        onClick={() => setMoved(null)}
        className={buttonClass("quiet", "small")}
      >
        안내 닫기
      </button>
    </div>
  );
}

export function AddScheduleItem({
  tripId,
  date,
}: {
  tripId: string;
  date: string;
}) {
  const {
    openKey,
    setOpenKey,
    places,
    searchEnabled,
    budget,
    companions,
    spineReadOnly,
  } = useOpen();
  const key = `add:${date}`;

  if (openKey !== key) {
    return (
      <button
        type="button"
        onFocus={ScheduleItemForm.preload}
        onPointerEnter={ScheduleItemForm.preload}
        onPointerDown={ScheduleItemForm.preload}
        onClick={() => setOpenKey(key)}
        className={`${ROW_GRID} min-h-10 w-full items-center rounded-[10px] text-left hover:bg-surface`}
      >
        <span />
        <span className="flex justify-center">
          <span
            aria-hidden
            className="size-5 rounded-full border-2 border-dashed border-field-line"
          />
        </span>
        <span className="text-sm text-sub">+ 일정 추가</span>
      </button>
    );
  }
  if (spineReadOnly) {
    // 기록·보기만의 새 일정은 언제나 내 일정(잔뼈, 서버도 그것만 넣는다). 예산이 없으면 정할 수 없으니 안내도 없다.
    return (
      <ScheduleItemForm
        mode="add"
        action={keepOnFailure(
          createScheduleItemAction.bind(null, tripId, date),
          ADD_FAILED,
        )}
        initialValues={{ ...EMPTY_SCHEDULE_FIELDS, date }}
        places={places}
        searchEnabled={searchEnabled}
        budget={budget ?? undefined}
        sides={budget ? MINE_SIDES : undefined}
        initialSide={budget ? "mine" : undefined}
        fixedWho="mine"
        companions={companions}
        onClose={() => setOpenKey(null)}
      />
    );
  }
  // "누구의 일정"은 혼자 여행에도 보인다(#104: 사람 수 기준 없음). 내 일정이면 금액 칸은 내 돈만.
  return (
    <ScheduleItemForm
      mode="add"
      action={keepOnFailure(
        createScheduleItemAction.bind(null, tripId, date),
        ADD_FAILED,
      )}
      initialValues={{ ...EMPTY_SCHEDULE_FIELDS, date }}
      places={places}
      searchEnabled={searchEnabled}
      tripId={tripId}
      budget={budget}
      sidesForWho={
        budget
          ? (who) =>
              itemSides(budget.mode, who === "mine", {
                shared: false,
                mine: false,
              })
          : undefined
      }
      initialSide={budget ? defaultSideFor(budget.mode, false) : undefined}
      sideFor={
        budget
          ? (who) => defaultSideFor(budget.mode, who === "mine")
          : undefined
      }
      whoOptions={WHO_OPTIONS}
      companions={companions}
      onClose={() => setOpenKey(null)}
    />
  );
}

// sortable: 손잡이로 끌 수 있는가(그날 척추가 둘 이상, #41). SortableContext 안에서만 쓴다.
// railTop·railBottom: 역 위·아래로 노선(레일)을 이어 그릴지. 첫 역 위·마지막 역 아래는 비운다.
// 잔뼈(#104 §5.10)는 앞 척추 아래 가지로 그리고 끌어 옮기지 않는다(같은 SortableContext 안에 있어 끄는 동안 자리는
// 비켜 주지만, 끌 수도 놓을 자리도 아니다). 남이 더해 준 잔뼈는 고치기·지우기·완료 없이 내 돈과 빠지기만.
export function ScheduleItemRow({
  tripId,
  item: initialItem,
  dateOptions,
  sortable,
  railTop,
  railBottom,
}: {
  tripId: string;
  item: RowItem;
  dateOptions: DateOption[];
  sortable: boolean;
  railTop: boolean;
  railBottom: boolean;
}) {
  const {
    openKey,
    setOpenKey,
    places,
    searchEnabled,
    budget,
    companions,
    naverMap,
    spineReadOnly,
    setMoved,
  } = useOpen();
  const { selected, inView } = useSelectedDay();
  const kakao = usePlaceProvider().provider === "kakao";
  const { data, save: saveTrip } = useSavedView();
  const row = data?.rows[initialItem.id];
  const item = row ? { ...initialItem, ...row } : initialItem;
  const bone = item.bone;
  // 남이 만들어 나를 더해 준 잔뼈(#104 §5.4).
  const guest = bone !== null && !bone.mine;
  // 고치기·지우기·완료가 없는 줄: 기록(#103)의 모두 일정 사본, 보기만(#104)의 모두 일정, 남이 더해 준 잔뼈.
  // 내 일정(잔뼈)은 고친다.
  const readOnly = (spineReadOnly && bone === null) || guest;
  // 끌어 옮기기는 모두의 순서를 바꾸므로 척추를 고칠 수 있을 때만(서버 writeDayOrder 도 같은 규칙으로 막는다).
  const canSort = sortable && !spineReadOnly;
  // 그런 줄에는 내 돈만 적을 수 있다(설계 §5.5 #103, §5.4 #104). 예산이 있으면 제목을 눌러 내 돈 양식을 연다.
  const moneyOnly = readOnly && budget !== null;
  const key = `edit:${item.id}`;
  const editing = !readOnly && openKey === key;
  // 완료 체크칸을 켜면 열리는 실제 지출 칸(#14 §5.7.3).
  const actualKey = `actual:${item.id}`;
  // 완료를 누를 수 없는 줄에서 여는 내 돈 실제 칸(#104 §5.6: 내 돈 실제는 완료와 상관없이).
  const mineActualKey = `mine-actual:${item.id}`;
  const enteringActual =
    budget !== null &&
    ((!readOnly && openKey === actualKey) || openKey === mineActualKey);
  // 내 돈 양식.
  const moneyKey = `money:${item.id}`;
  const enteringMoney = moneyOnly && openKey === moneyKey;
  // 입력칸으로 열린 줄은 끌지 않는다. 다른 줄이 움직일 때 자리를 비켜 주도록 노드는 늘 등록한다.
  // 잔뼈는 끌지도, 놓을 자리도 아니다(순서를 저장하지 않는다, §5.5).
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: bone !== null || !canSort || editing || enteringMoney,
    attributes: { roleDescription: "순서 바꾸기" },
  });
  const sortStyle = {
    transform: CSS.Translate.toString(transform),
    transition,
  };
  const [done, setOptimisticDone] = useOptimistic(item.done);
  const [error, setError] = useState<string | null>(null);
  const [, startToggle] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [leaving, startLeave] = useTransition();

  // 완료 저장 실패 문구는 잠깐만 보인다(연결이 돌아온 뒤에도 실패처럼 남지 않게).
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), ERROR_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [error]);

  function closeActual() {
    setOpenKey((current) =>
      current === actualKey || current === mineActualKey ? null : current,
    );
  }

  // 누르면 바로 화면에 반영하고 저장한다. 실패하면 전환이 끝날 때 서버 값으로 돌아가고 문구를 보인다.
  // 예산이 있으면 켤 때 실제 지출 칸을 연다. 완료를 풀어도 실제 지출은 지우지 않는다(#89 §5.6: 미리 결제한 일정,
  // 사람마다인 실제). 실제를 지우려면 칸을 비우고 저장한다.
  function toggleDone() {
    const next = !done;
    if (next && budget) setOpenKey(actualKey);
    else closeActual();
    setError(null);
    startToggle(async () => {
      setOptimisticDone(next);
      // 연결이 끊기면 요청 자체가 실패(reject)한다. 오류 화면으로 넘기지 않고 같은 실패 문구로 되돌린다.
      const ok = await saveTrip(tripId, {
        kind: "done",
        item: item.id,
        done: next,
      }).then(
        (result) => result.ok,
        () => false,
      );
      if (!ok) {
        setError(SAVE_FAILED);
        // 완료가 되돌아갔으니 실제 지출 칸도 닫는다(#14 리뷰).
        closeActual();
      }
    });
  }

  function onDelete() {
    if (!window.confirm("이 일정을 삭제할까요?")) return;
    setError(null);
    startDelete(async () => {
      try {
        await deleteScheduleItemAction(tripId, item.id);
        // 지운 일정의 "저장하지 못했어요" 안내는 남길 까닭이 없다.
        setMoved((current) => (current?.itemId === item.id ? null : current));
      } catch (thrown) {
        setError(failureText(thrown, DELETE_FAILED));
      }
    });
  }

  // 남이 더해 준 잔뼈에서 빠진다(#104 §5.4). 내 그 잔뼈 내 돈은 서버가 일정 밖으로 옮긴다.
  function onLeave() {
    if (!window.confirm("이 일정에서 빠질까요? 내 돈은 일정 밖으로 옮겨져요."))
      return;
    setError(null);
    startLeave(async () => {
      await leaveScheduleItemAction(tripId, item.id).catch((thrown) =>
        setError(failureText(thrown)),
      );
    });
  }

  // 저장에 성공하면 같은 전환 안에서 입력칸을 닫는다. 날짜를 옮기면 줄이 다른 날 칸에서 새로 그려져
  // 양식의 effect 가 돌기 전에 사라지므로, effect 로 닫으면 옮겨 간 자리에서 입력칸이 다시 열린다.
  async function saveAndClose(
    prev: ScheduleFormState,
    formData: FormData,
  ): Promise<ScheduleFormState> {
    const next = await updateScheduleItemAction(
      tripId,
      item.id,
      prev,
      formData,
    );
    // 저장된 날짜. 날짜를 건드리지 않았으면 그 사이 다른 사람이 옮긴 날일 수 있다(#347).
    const to = next.values.date;
    const target = dateOptions.find((option) => option.value === to);
    const inTrip = dateOptions.some(
      (option) => option.value === item.date && option.dayNumber !== null,
    );
    const from = inTrip ? item.date : null;
    if (next.itemSaved && to !== item.date) {
      // 일정만 옮겨지고 금액·사람은 저장하지 못했다. 양식은 옮겨 간 자리에서 새로 그려져 오류와 적은 값을 잃으므로
      // 닫고, 떠난 날 목록 아래에 남겨 알린다(#337).
      setOpenKey((current) => (current === key ? null : current));
      setMoved({
        itemId: item.id,
        from,
        text: target?.dayNumber
          ? `${target.dayNumber}일차로 옮겼어요. ${next.formError}`
          : (next.formError ?? ""),
        failed: true,
      });
    } else if (next.savedAt !== prev.savedAt) {
      // 저장하는 사이 다른 입력칸을 열었으면 그것은 그대로 둔다.
      setOpenKey((current) => (current === key ? null : current));
      // 그날만 보거나 긴 여행의 다른 묶음으로 옮겼으면 줄이 사라지므로 어디로 갔는지 알린다.
      const notice: Moved | null =
        (selected !== "all" || !inView(to)) &&
        to !== item.date &&
        target?.dayNumber
          ? {
              itemId: item.id,
              from,
              text: `${target.dayNumber}일차로 옮겼어요`,
              failed: false,
            }
          : null;
      // 다른 일정의 "저장하지 못했어요" 안내는 덮지 않는다.
      setMoved((current) =>
        current?.failed && current.itemId !== item.id ? current : notice,
      );
    }
    return next;
  }

  if (editing) {
    // 쪽마다 처음 값(#89). 내 돈 쪽은 mine* 칸으로 보낸다.
    const fieldsOf = (money: RowMoney | null) => {
      const estimate = budget
        ? amountFieldValues(money?.estimate ?? null, budget)
        : null;
      const actual = budget
        ? amountFieldValues(money?.actual ?? null, budget)
        : null;
      const detail = actualDetailValues(money?.actual ?? null);
      return {
        estimateAmount: estimate?.amount ?? "",
        estimateCurrency: estimate?.currency ?? "",
        actualAmount: actual?.amount ?? "",
        actualCurrency: actual?.currency ?? "",
        actualPaidOn: detail.paidOn,
        actualRate: detail.rate,
      };
    };
    const shared = fieldsOf(item.money.shared);
    const mine = fieldsOf(item.money.mine);
    // 잔뼈는 내 돈 쪽만(itemSides). 기록은 내 돈 쪽만.
    const sides = budget
      ? spineReadOnly
        ? MINE_SIDES
        : rowSides(budget, item)
      : undefined;
    const preferred = budget
      ? defaultSideFor(budget.mode, bone !== null)
      : undefined;
    const initialSide =
      sides && preferred && !sides.includes(preferred) ? sides[0] : preferred;
    // 고치기에는 "누구" 칸이 없다(#104 §5.4: 척추·잔뼈는 바꾸지 않고, 서버는 지금 일정으로 정한다).
    // 내 잔뼈면 "같이 갈 사람" 칸을 보인다(주인만 여기 온다: 남의 잔뼈는 readOnly).
    // 실제가 있는 쪽은 펼쳐 연다. 완료한 일정은 실제가 없어도 처음 보이는 쪽을 펼쳐 연다(#89 전과 같은 모양).
    // 펼치기만 해서는 그 쪽을 쓰지 않는다(양식의 고친 쪽 표시).
    const actualOf = (money: RowMoney | null, side: Side) => ({
      open: money?.actual != null || (item.done && side === initialSide),
      rateSource: money?.actual?.rateSource ?? null,
    });
    return (
      <li ref={setNodeRef} style={sortStyle}>
        <ScheduleItemForm
          mode="edit"
          action={keepOnFailure(saveAndClose)}
          tripId={tripId}
          initialValues={{
            ...EMPTY_SCHEDULE_FIELDS,
            date: item.date,
            time: item.time,
            title: item.title ?? "",
            place: item.place ?? "",
            placeId: item.placeId ?? "",
            memo: item.memo ?? "",
            ...shared,
            mineEstimateAmount: mine.estimateAmount,
            mineEstimateCurrency: mine.estimateCurrency,
            mineActualAmount: mine.actualAmount,
            mineActualCurrency: mine.actualCurrency,
            mineActualPaidOn: mine.actualPaidOn,
            mineActualRate: mine.actualRate,
          }}
          dateOptions={dateOptions}
          places={places}
          searchEnabled={searchEnabled}
          budget={spineReadOnly ? (budget ?? undefined) : budget}
          sides={sides}
          initialSide={initialSide}
          actual={{
            shared: actualOf(item.money.shared, "shared"),
            mine: actualOf(item.money.mine, "mine"),
          }}
          bone={bone !== null}
          companions={bone !== null ? companions : undefined}
          initialPeople={bone?.people.map((person) => person.userId)}
          onClose={() =>
            setOpenKey((current) => (current === key ? null : current))
          }
          onDelete={onDelete}
          deleting={deleting}
          deleteError={error}
        />
      </li>
    );
  }

  if (enteringMoney && budget) {
    const mine = {
      estimate: amountFieldValues(item.money.mine?.estimate ?? null, budget),
      actual: amountFieldValues(item.money.mine?.actual ?? null, budget),
      detail: actualDetailValues(item.money.mine?.actual ?? null),
    };
    const shared = item.money.shared;
    const sharedLines = [
      shared?.estimate
        ? `예상 ${formatMoney(shared.estimate.amount, shared.estimate.currency)}`
        : null,
      shared?.actual
        ? `실제 ${formatMoney(shared.actual.amount, shared.actual.currency)}`
        : null,
    ].filter((line): line is string => line !== null);
    return (
      <li ref={setNodeRef} style={sortStyle}>
        <ScheduleMoneyForm
          action={keepOnFailure(
            setScheduleItemMineMoneyAction.bind(null, tripId, item.id),
          )}
          initialValues={{
            ...EMPTY_SCHEDULE_FIELDS,
            date: item.date,
            mineEstimateAmount: mine.estimate.amount,
            mineEstimateCurrency: mine.estimate.currency,
            mineActualAmount: mine.actual.amount,
            mineActualCurrency: mine.actual.currency,
            mineActualPaidOn: mine.detail.paidOn,
            mineActualRate: mine.detail.rate,
          }}
          name={item.title ?? item.place ?? ""}
          note={
            guest
              ? "만든 사람만 일정을 고칠 수 있어요. 내 돈은 적을 수 있어요."
              : "함께 쓰던 일정이라 내 돈만 적을 수 있어요."
          }
          sharedLines={sharedLines}
          budget={budget}
          actual={{
            // 내 돈 실제는 완료와 상관없이 적는다(§5.6). 실제가 있거나 끝낸 일정이면 실제 칸을 펼쳐 연다.
            open: item.money.mine?.actual != null || item.done,
            rateSource: item.money.mine?.actual?.rateSource ?? null,
          }}
          onClose={() =>
            setOpenKey((current) => (current === moneyKey ? null : current))
          }
        />
      </li>
    );
  }

  // 이어진 장소가 목록에 있으면 그 장소의 Google 지도 링크(장소 id 포함), 잔뼈의 Google 장소면 그 id 로,
  // 아니면 글자로 검색. 한국 장소는 네이버 지도 검색(#36, 이름표만).
  // 카카오 장소(#287, 이어진 장소의 카카오 id 또는 잔뼈의 카카오 id)는 카카오맵 장소 링크.
  const listedPlace =
    item.placeId !== null
      ? places.find((place) => place.id === item.placeId)
      : undefined;
  const kakaoPlaceId =
    item.placeId !== null
      ? (listedPlace?.kakaoPlaceId ?? null)
      : item.placeKakaoId;
  const linkedPlace =
    item.placeId !== null
      ? listedPlace
      : item.placeGoogleId !== null && item.place
        ? { label: item.place, googlePlaceId: item.placeGoogleId }
        : undefined;
  // 이어진 장소는 그 장소의 나라로, 잔뼈 장소·글자만 적은 장소는 나라를 몰라 여행의 주 나라로(#134).
  // 국내 여행(카카오)은 Google·네이버 링크를 붙이지 않는다. 카카오 장소를 고르지 않은 글자 장소는 카카오맵 검색(#287).
  const useNaver = opensNaver(naverMap, item.placeId);
  const placeHref = kakaoPlaceId
    ? kakaoPlaceUrl(kakaoPlaceId)
    : linkedPlace && !kakao
      ? useNaver
        ? naverPlaceUrl(naverMap, item.placeId, linkedPlace.label)
        : placeUrl(linkedPlace)
      : item.place
        ? kakao
          ? kakaoSearchUrl(item.place)
          : useNaver
            ? naverSearchUrl(item.place)
            : mapsSearchUrl(item.place)
        : null;
  // 제목이 없으면 장소 이름이 제목 자리에 온다(#35).
  const name = item.title ?? item.place ?? "";

  const placeLink = item.place && placeHref && (
    <a
      href={placeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="self-start text-sm text-sub break-words hover:underline"
    >
      📍 {item.title === null ? "지도에서 보기" : item.place}
    </a>
  );
  const memo = item.memo && (
    <p className="text-sm whitespace-pre-wrap break-words text-sub">
      {item.memo}
    </p>
  );
  const actualEntry = enteringActual && budget && (
    <ActualEntry
      tripId={tripId}
      item={item}
      budget={budget}
      mineOnly={openKey === mineActualKey}
      onClose={closeActual}
    />
  );
  const errorLine = error && (
    <p role="alert" className={errorTextClass}>
      {error}
    </p>
  );
  // 제목: 고칠 수 있으면 고치기 양식, 내 돈만이면 내 돈 양식, 아니면 글자만.
  const titleClass = "min-w-0 text-left font-medium break-words";
  const title = moneyOnly ? (
    <button
      type="button"
      onFocus={ScheduleMoneyForm.preload}
      onPointerEnter={ScheduleMoneyForm.preload}
      onPointerDown={ScheduleMoneyForm.preload}
      onClick={() => setOpenKey(moneyKey)}
      // sr-only 덧말은 Chrome 이 블록으로 보아 이름에 빈칸을 넣어 "… , 내 돈 적기"로 읽혔다(#120). 이름을 통째로 준다.
      aria-label={`${name}, 내 돈 적기`}
      className={`${titleClass} hover:underline`}
    >
      {name}
    </button>
  ) : readOnly ? (
    <span className={titleClass}>{name}</span>
  ) : (
    <button
      type="button"
      onFocus={ScheduleItemForm.preload}
      onPointerEnter={ScheduleItemForm.preload}
      onPointerDown={ScheduleItemForm.preload}
      onClick={() => setOpenKey(key)}
      className={`${titleClass} hover:underline`}
    >
      {name}
    </button>
  );
  // 완료를 누를 수 없는 줄에서 내 돈 실제를 바로 적는 단추(§5.6). 예산이 있을 때만.
  const mineActualButton = readOnly && budget !== null && !enteringActual && (
    <button
      type="button"
      onClick={() => setOpenKey(mineActualKey)}
      className={buttonClass("quiet", "small")}
    >
      실제 지출
      <span className="sr-only"> 적기, {name}</span>
    </button>
  );

  // 잔뼈 줄(§5.10): 시각 | 지나가는 레일과 가지 | 작은 완료 동그라미·제목·사람 이름표 | (손잡이 없음).
  // 줄 가운데(위에서 18px)에 레일에서 오른쪽으로 가지를 그린다.
  if (bone !== null) {
    return (
      <li
        ref={setNodeRef}
        style={sortStyle}
        className={`${ROW_GRID} relative py-0.5`}
      >
        {item.time ? (
          <span className="text-sm leading-8 font-semibold text-sub tabular-nums">
            {item.time}
          </span>
        ) : (
          <span />
        )}
        <span aria-hidden className="relative self-stretch">
          {railTop && <span className={`${RAIL} -top-0.5 h-[19px]`} />}
          {railBottom && <span className={`${RAIL} top-4 -bottom-0.5`} />}
          <span className="absolute top-4 left-1/2 -right-2 h-0.5 bg-(--line)" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <div
            className={`flex min-h-8 items-center gap-1 ${done ? "text-sub" : ""}`}
          >
            {readOnly ? (
              <span className="flex size-8 shrink-0 items-center justify-center">
                <span
                  className={`size-3.5 rounded-full border-2 border-(--line) ${done ? "bg-(--line)" : "bg-background"}`}
                />
                <span className="sr-only">
                  {done ? "완료함" : "완료 안 함"}
                </span>
              </span>
            ) : (
              <label className="relative flex size-8 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={toggleDone}
                  aria-label={`${name} 완료`}
                  className="size-4 cursor-pointer appearance-none rounded-full border-2 border-(--line) bg-background checked:bg-(--line)"
                />
              </label>
            )}
            {title}
          </div>
          <div
            className={`flex flex-col gap-0.5 pl-9 ${done ? "text-sub" : ""}`}
          >
            <p className="text-xs text-sub">{boneLabel(bone)}</p>
            {placeLink}
            {memo}
          </div>
          {guest && (
            <div className="flex flex-wrap gap-1 pl-6">
              <button
                type="button"
                onClick={onLeave}
                disabled={leaving}
                className={buttonClass("quiet", "small")}
              >
                {leaving ? "빠지는 중…" : "빠지기"}
              </button>
              {mineActualButton}
            </div>
          )}
          {actualEntry && <div className="pl-9">{actualEntry}</div>}
          {errorLine}
        </div>
        <span />
      </li>
    );
  }

  const handle = canSort ? (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`${name || "일정"} 순서 옮기기`}
      className="flex h-10 w-full cursor-grab touch-none items-center justify-center rounded text-sub select-none hover:text-foreground active:cursor-grabbing"
    >
      ⠿
    </button>
  ) : (
    <span />
  );

  // 노선 한 역(#53 설계 §5.4 6): 시각 | 레일·역 | 제목·장소·메모 | 손잡이.
  // 역 동그라미가 완료 체크칸이다(모양만 바꾼 input checkbox 라 키보드·화면 읽기는 그대로).
  // 손잡이로만 끈다(줄을 눌러 고치기·줄 위 터치 스크롤과 겹치지 않게). 손잡이에만 touch-action: none.
  return (
    <li
      ref={setNodeRef}
      style={sortStyle}
      className={`${ROW_GRID} relative py-1 ${isDragging ? "z-10 rounded-[10px] bg-surface shadow-lg" : ""}`}
    >
      {item.time ? (
        <span className="pt-2 text-[15px] font-bold tabular-nums">
          {item.time}
        </span>
      ) : (
        <span className="pt-2.5 text-xs text-sub">시각 없음</span>
      )}
      <span className="relative flex justify-center self-stretch">
        {/* 줄의 py-1 만큼 위아래로 늘려 이웃 줄의 레일과 잇는다. 역 중심은 이 칸 위에서 20px. */}
        {railTop && <span aria-hidden className={`${RAIL} -top-1 h-6`} />}
        {railBottom && (
          <span aria-hidden className={`${RAIL} top-5 -bottom-1`} />
        )}
        {readOnly ? (
          // 기록의 모두 일정(#103): 끝냄은 그날 모습 그대로 보이기만 한다.
          <span className="relative z-10 flex size-10 items-center justify-center">
            <span
              className={`size-5 rounded-full border-[3px] border-(--line) ${done ? "bg-(--line)" : "bg-background"}`}
            />
            <span className="sr-only">{done ? "완료함" : "완료 안 함"}</span>
          </span>
        ) : (
          <label className="relative z-10 flex size-10 cursor-pointer items-center justify-center">
            <input
              type="checkbox"
              checked={done}
              onChange={toggleDone}
              aria-label={`${name} 완료`}
              className="size-5 cursor-pointer appearance-none rounded-full border-[3px] border-(--line) bg-background checked:bg-(--line)"
            />
          </label>
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 pt-1.5">
        {/* 완료된 일정은 보조 색. 완료 뒤에 여는 실제 지출 칸은 그대로 둔다(#14 리뷰). */}
        <div className={`flex flex-col gap-0.5 ${done ? "text-sub" : ""}`}>
          {title}
          {placeLink}
          {memo}
        </div>
        {mineActualButton && <div>{mineActualButton}</div>}
        {actualEntry}
        {errorLine}
      </div>
      {handle}
    </li>
  );
}

// 완료 체크칸을 켠 뒤 그 줄 아래에 열리는 실제 지출 칸 하나(§5.7.3). 처음 값은 적어 둔 실제 → 예상 → 빈칸.
// 저장하면 닫히고, 건너뛰기(돈을 안 쓴 일정)는 실제를 쓰지 않고 닫는다. 빈칸으로 저장하면 실제를 지운다.
// 쓰는 쪽은 방식의 기본 쪽(#89). 보일 쪽이 둘이면(둘 다 여행, 반대쪽 행이 남은 일정) [모임] [내 돈] 전환을 보이고,
// 쪽마다 적던 값을 따로 둔다. 저장은 고른 쪽 하나만. 잔뼈는 내 돈 쪽만(#104).
// mineOnly: 완료를 누를 수 없는 줄의 "실제 지출" 단추로 열었다(내 돈 쪽만, 완료와 상관없이, §5.6).
function ActualEntry({
  tripId,
  item,
  budget,
  mineOnly,
  onClose,
}: {
  tripId: string;
  item: RowItem;
  budget: EditorBudget;
  mineOnly: boolean;
  onClose: () => void;
}) {
  const { spineReadOnly } = useOpen();
  const [sides] = useState(() =>
    spineReadOnly || mineOnly ? MINE_SIDES : rowSides(budget, item),
  );
  const [side, setSide] = useState<Side>(() => {
    const preferred = defaultSideFor(budget.mode, item.bone !== null);
    return sides.includes(preferred) ? preferred : sides[0];
  });
  const [entries, setEntries] = useState<
    Record<Side, { amount: string; currency: string }>
  >(() => {
    const initial = (money: RowMoney | null) =>
      amountFieldValues(money?.actual ?? money?.estimate ?? null, budget);
    return {
      shared: initial(item.money.shared),
      mine: initial(item.money.mine),
    };
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = `actual-${item.id}`;
  const { amount, currency } = entries[side];

  useLayoutEffect(() => {
    inputRef.current?.focus();
  }, []);

  function setEntry(patch: Partial<{ amount: string; currency: string }>) {
    setEntries((current) => ({
      ...current,
      [side]: { ...current[side], ...patch },
    }));
  }

  const { save: saveTrip } = useSavedView();
  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startSave(async () => {
      const result = await saveTrip(tripId, {
        kind: "actual",
        item: item.id,
        side,
        amount,
        currency,
      }).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
      if (result.ok) {
        onClose();
      } else setError(result.error);
    });
  }

  const choices = budget.localCurrency
    ? [budget.localCurrency, budget.currency]
    : null;
  return (
    <form onSubmit={save} noValidate className="mt-1 flex flex-col gap-1">
      {sides.length > 1 && (
        <SideSwitch
          name={`actual-side-${item.id}`}
          sides={sides}
          value={side}
          onChange={(next) => {
            setSide(next);
            setError(null);
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="text-sm font-medium">
          실제 지출
        </label>
        <input
          ref={inputRef}
          id={inputId}
          value={amount}
          onChange={(e) => setEntry({ amount: e.target.value })}
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          className={`${fieldClass} h-8 w-32`}
        />
        {choices && (
          <select
            value={currency}
            onChange={(e) => setEntry({ currency: e.target.value })}
            aria-label="실제 지출 통화"
            className={`${fieldClass} h-8 w-auto`}
          >
            {choices.map((code) => (
              <option key={code} value={code}>
                {currencyLabel(code)}
              </option>
            ))}
          </select>
        )}
        <button
          type="submit"
          disabled={saving}
          className={buttonClass("primary", "small")}
        >
          {saving ? "저장하는 중…" : "저장"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={buttonClass("quiet", "small")}
        >
          건너뛰기
        </button>
      </div>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </form>
  );
}
