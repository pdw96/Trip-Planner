"use client";

import {
  useActionState,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  cardClass,
  errorTextClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/app/ui/styles";
import { kakaoPlaceUrl } from "@/lib/kakao-local";
import {
  type NaverRule,
  naverPlaceUrl,
  opensNaver,
  placeUrl,
} from "@/lib/leg-display";
import { deletePlaceConfirmText } from "@/lib/lodging-days";
import type { PlaceFormState } from "@/lib/place-input";
import { failureText, keepOnFailure } from "../action-failure";
import { FormAlert } from "../form-alert";
import { FormBaseFields } from "../form-base-fields";
import { DELETE_FAILED } from "../messages";
import { deletePlaceAction, updatePlaceAction } from "../place-actions";
import {
  CATEGORY_ICONS,
  categoryLabel,
  type PanelPlace,
  scheduleDaysText,
} from "./map-types";
import { PlaceFieldInputs } from "./place-fields";
import { usePlaceProvider } from "./place-provider";
import { RegionField } from "./region-field";

// "가 볼 곳" 목록의 한 줄. ⋯ 메뉴에서 그 자리 고치기(이름표·종류·메모)와 삭제.
// 고치기 칸은 한 번에 하나다: 어느 줄이 열렸는지는 패널이 쥐고 있다(editing, onEdit, onCloseEdit).
export function PlaceRow({
  tripId,
  place,
  highlighted,
  distance,
  editing,
  onEdit,
  onCloseEdit,
  onShowOnMap,
  naverMap,
  readOnly,
  lodgingDays,
}: {
  tripId: string;
  place: PanelPlace;
  highlighted: boolean;
  // 전체 보기에서 가까운 순 기준을 골랐을 때만: "기준" 또는 "3.4km".
  distance: string | null;
  editing: boolean;
  onEdit: () => void;
  onCloseEdit: () => void;
  // 지도가 있고 이 장소에 좌표가 있을 때만.
  onShowOnMap: (() => void) | null;
  // 이 장소가 네이버 지도로 열리는지 정하는 규칙(#36, #134).
  naverMap: NaverRule;
  // 떼어 낸 기록(#103)·보기만(#104)의 장소: ⋯ 메뉴(고치기·삭제) 없이 보기만.
  readOnly: boolean;
  // 이 장소가 숙소인 구간의 첫 일차들. 지우면 그날부터 숙소가 빈다는 것을 확인 창에 알린다(#118).
  lodgingDays: number[];
}) {
  const [deleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // 국내 여행(#287)은 카카오맵 링크만 붙인다(Google·네이버 링크·지역 칸 없음).
  const kakao = usePlaceProvider().provider === "kakao";

  function onDelete() {
    if (!window.confirm(deletePlaceConfirmText(lodgingDays))) return;
    setDeleteError(null);
    startDelete(async () => {
      await deletePlaceAction(tripId, place.id).catch((thrown) =>
        setDeleteError(failureText(thrown, DELETE_FAILED)),
      );
    });
  }

  if (editing && !readOnly) {
    return (
      <li className="py-2">
        <PlaceEditForm
          tripId={tripId}
          place={place}
          withRegion={!kakao}
          onClose={onCloseEdit}
        />
      </li>
    );
  }

  const days = scheduleDaysText(place.scheduleDays);
  const located = place.lat !== null && place.lng !== null;

  return (
    <li
      className={`flex items-start gap-3 rounded-[10px] px-2 py-2 ${highlighted ? "bg-warn-surface" : ""} ${deleting ? "opacity-50" : ""}`}
    >
      <span className="w-9 shrink-0 pt-0.5 text-sm text-sub">
        {categoryLabel(place.category)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {kakao ? (
          <p className="self-start font-medium break-words">
            {CATEGORY_ICONS[place.category]} {place.label}
          </p>
        ) : (
          <a
            href={
              opensNaver(naverMap, place.id)
                ? naverPlaceUrl(naverMap, place.id, place.label)
                : // 카카오 장소인데 Google 여행이면(있어선 안 됨) 링크 없는 글자.
                  (placeUrl(place) ?? undefined)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="self-start font-medium break-words hover:underline"
          >
            {CATEGORY_ICONS[place.category]} {place.label}
          </a>
        )}
        {place.memo && (
          <p className="text-sm break-words text-sub">“{place.memo}”</p>
        )}
        {kakao ? (
          place.kakaoPlaceId !== null && (
            <a
              href={kakaoPlaceUrl(place.kakaoPlaceId)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${place.label} 카카오맵에서 보기`}
              className="self-start text-sm text-sub hover:underline"
            >
              카카오맵 ↗
            </a>
          )
        ) : (
          <p className="text-sm text-sub">{place.regionLabel}</p>
        )}
        {(days || distance) && (
          <p className="text-sm text-sub">
            {[distance, days].filter(Boolean).join(" · ")}
          </p>
        )}
        {!located && (
          <p className="text-sm text-warn">
            위치 정보를 다시 불러오지 못했어요.
          </p>
        )}
        {deleteError && (
          <p role="alert" className={errorTextClass}>
            {deleteError}
          </p>
        )}
      </div>
      {onShowOnMap && located && (
        <button
          type="button"
          onClick={onShowOnMap}
          aria-label={`${place.label} 지도에서 보기`}
          className="shrink-0 rounded-[8px] px-2 py-1 text-sm text-sub hover:bg-surface hover:text-foreground"
        >
          지도
        </button>
      )}
      {!readOnly && (
        <RowMenu
          label={place.label}
          disabled={deleting}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      )}
    </li>
  );
}

// ⋯ 메뉴. 바깥을 누르거나 Esc 를 누르면 닫히고, 화면을 떠날 때도 닫는다(Activity 보관, docs/status.md).
function RowMenu({
  label,
  disabled,
  onEdit,
  onDelete,
}: {
  label: string;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => () => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const itemClass = "block w-full px-4 py-2 text-left text-sm hover:bg-surface";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-label={`${label} 메뉴`}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="rounded-[8px] px-2 py-1 text-sub hover:bg-surface hover:text-foreground disabled:opacity-50"
      >
        ⋯
      </button>
      {open && (
        <div
          id={menuId}
          className="absolute right-0 z-10 mt-1 w-28 overflow-hidden rounded-[10px] border border-rule bg-background py-1 shadow-lg"
        >
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
            className={itemClass}
          >
            고치기
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className={`${itemClass} text-danger`}
          >
            삭제
          </button>
        </div>
      )}
    </div>
  );
}

function PlaceEditForm({
  tripId,
  place,
  withRegion,
  onClose,
}: {
  tripId: string;
  place: PanelPlace;
  // 국내 여행(#287)은 지역 칸이 없다(지역은 ③ 에서 정한다).
  withRegion: boolean;
  onClose: () => void;
}) {
  // 저장에 성공하면 같은 전환 안에서 닫는다(schedule-editor.tsx 와 같은 이유: 목록 순서가 바뀌어도 다시 열리지 않게).
  async function saveAndClose(
    prev: PlaceFormState,
    formData: FormData,
  ): Promise<PlaceFormState> {
    const next = await updatePlaceAction(tripId, place.id, prev, formData);
    if (next.savedAt !== prev.savedAt) onClose();
    return next;
  }

  const [state, formAction, pending] = useActionState(
    keepOnFailure(saveAndClose),
    {
      values: {
        // 고치기는 Google id 를 읽지 않는다(parsePlaceEdit). 카카오 장소(#287)는 빈 값.
        googlePlaceId: place.googlePlaceId ?? "",
        label: place.label,
        category: place.category,
        memo: place.memo ?? "",
      },
      errors: {},
      formError: null,
      savedAt: null,
    },
  );
  const idPrefix = useId();
  const labelRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    labelRef.current?.focus();
  }, []);

  return (
    <form
      action={formAction}
      noValidate
      className={`flex flex-col gap-4 ${cardClass}`}
    >
      <PlaceFieldInputs
        idPrefix={idPrefix}
        values={state.values}
        errors={state.errors}
        labelRef={labelRef}
      />
      <FormBaseFields
        initial={{
          label: place.label,
          category: place.category,
          memo: place.memo ?? "",
        }}
        values={state.values}
      />
      {withRegion && (
        <RegionField
          label={place.regionLabel}
          region={place.region}
          error={state.errors.region}
        />
      )}
      <FormAlert message={state.formError} result={state} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "저장하는 중…" : "저장"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className={secondaryButtonClass}
        >
          취소
        </button>
      </div>
    </form>
  );
}
