"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { isUuid } from "@/lib/ids";
import { type NaverRule, naverPlaceUrl } from "@/lib/leg-display";
import {
  type MobilePlatform,
  mobilePlatform,
  type NaverPlace,
  naverRouteUrl,
} from "@/lib/naver-directions";
import { isOnBackdrop, lockPageScroll } from "./sheet-dialog";

// 이동 줄의 네이버 링크(#36, #109). 휴대폰이고 길찾기가 켜져 있으면 [네이버 길찾기] → 도착지 후보 시트 → 네이버 지도 앱
// 대중교통 길찾기(출발지 = 현재 위치). 아니면(PC, 꺼짐, 잔뼈 장소) 지금처럼 네이버 지도 이름 검색 링크.

const linkClass = "whitespace-nowrap text-sub hover:underline";

const noop = () => () => {};
function usePlatform(): MobilePlatform | null {
  // 서버에서는 휴대폰 종류를 모르므로 검색 링크로 그리고, 브라우저에서 다시 정한다.
  return useSyncExternalStore(
    noop,
    () => mobilePlatform(navigator.userAgent),
    () => null,
  );
}

export function NaverLink({
  rule,
  placeId,
  label,
}: {
  rule: NaverRule;
  placeId: string | null;
  label: string;
}) {
  const platform = usePlatform();
  const [open, setOpen] = useState(false);
  const searchUrl = naverPlaceUrl(rule, placeId, label);
  const tripId = rule.directionsTripId;
  if (!platform || !tripId || placeId === null || !isUuid(placeId)) {
    return (
      <a
        href={searchUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        네이버 지도 ↗
      </a>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${linkClass} underline-offset-2`}
      >
        네이버 길찾기
      </button>
      <NaverDirectionsSheet
        open={open}
        tripId={tripId}
        placeId={placeId}
        label={label}
        platform={platform}
        searchUrl={searchUrl}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

type Load =
  | { kind: "loading" }
  | { kind: "done"; places: NaverPlace[] }
  | { kind: "failed" };

// dialog 는 늘 그려 두고 open 으로 여닫는다(day-picker-sheet 와 같다). 열 때마다 dialog 를 새로 그리면
// 닫을 때의 close 이벤트가 다음에 연 판을 닫는다.
function NaverDirectionsSheet({
  open,
  tripId,
  placeId,
  label,
  platform,
  searchUrl,
  onClose,
}: {
  open: boolean;
  tripId: string;
  placeId: string;
  label: string;
  platform: MobilePlatform;
  searchUrl: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // open 이 켜지면 모달로 열고, 꺼지거나 사라지면 닫는다(Esc 는 브라우저가 닫고 close 이벤트로 알린다).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const unlock = lockPageScroll();
    // 후보를 눌러 네이버 지도 앱으로 넘어가면 닫는다. 누르자마자 닫지 않는 까닭: 앱이 없어 열리지 않으면
    // (아이폰 Safari) 시트에 남은 검색 링크를 써야 한다.
    const onHide = () => {
      if (document.visibilityState === "hidden") onCloseRef.current();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      unlock();
      if (dialog.open) dialog.close();
    };
  }, [open]);

  // 열 때마다 새로 묻는다(결과는 저장하지 않는다).
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch(`/trips/${tripId}/naver-places?${new URLSearchParams({ placeId })}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = (await res.json()) as
          | { ok: true; places: NaverPlace[] }
          | { ok: false };
        setLoad(
          res.ok && body.ok
            ? { kind: "done", places: body.places }
            : { kind: "failed" },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoad({ kind: "failed" });
      });
    return () => {
      controller.abort();
      // 닫을 때 비워 둔다: 다시 열 때 지난 결과가 한 번 그려지지 않게.
      setLoad({ kind: "loading" });
    };
  }, [open, tripId, placeId]);

  const appname = typeof window === "undefined" ? "" : window.location.origin;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: 바깥(backdrop) 클릭 닫기. 키보드는 dialog 기본 동작(Esc)으로 닫힌다
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (isOnBackdrop(e)) onClose();
      }}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none flex-col rounded-t-3xl bg-background p-0 text-foreground backdrop:bg-foreground/30 open:flex sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-rule px-5 pt-5 pb-3">
        <h2 id={titleId} className="min-w-0 text-lg font-bold break-words">
          {label} 어디로 갈까요?
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="flex size-9 shrink-0 items-center justify-center rounded-[8px] text-xl hover:bg-surface"
        >
          ✕
        </button>
      </div>
      <div className="flex flex-col gap-1 overflow-y-auto px-3 py-3">
        {load.kind === "loading" && (
          <p className="px-2 py-3 text-sm text-sub">네이버에서 찾는 중…</p>
        )}
        {load.kind === "failed" && (
          <p className="px-2 py-3 text-sm text-sub">
            지금은 네이버 후보를 가져올 수 없어요.
          </p>
        )}
        {load.kind === "done" && load.places.length === 0 && (
          <p className="px-2 py-3 text-sm text-sub">
            네이버에서 찾지 못했어요.
          </p>
        )}
        {load.kind === "done" && load.places.length > 0 && (
          <ul className="flex flex-col">
            {load.places.map((p) => (
              <li key={`${p.lat},${p.lng},${p.name}`}>
                <a
                  href={naverRouteUrl(platform, p, appname)}
                  className="flex flex-col gap-0.5 rounded-[10px] px-2 py-2.5 hover:bg-surface"
                >
                  <span className="font-medium break-words">{p.name}</span>
                  {p.address && (
                    <span className="text-sm break-words text-sub">
                      {p.address}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        )}
        <a
          href={searchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-2 py-3 text-sm text-sub underline"
        >
          목록에 없어요 · 네이버 지도에서 검색 ↗
        </a>
        <p className="px-2 pb-1 text-xs text-sub">
          고르면 네이버 지도 앱이 지금 있는 곳에서 출발하는 대중교통 길찾기로
          열려요. 검색 결과 제공: 네이버
        </p>
      </div>
    </dialog>
  );
}
