"use client";
import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Side } from "@/lib/budget-wallets";
import { refreshFlight } from "@/lib/refresh-flight";
import type {
  BudgetSettingsFormState,
  saveActual,
  saveDone,
} from "../save-service";
import type { SavedData } from "./saved-data";

type SaveRequest =
  | { kind: "done"; item: string; done: boolean }
  | {
      kind: "actual";
      item: string;
      side: Side;
      amount: string;
      currency: string;
    }
  | { kind: "settings"; form: FormData };
type SaveResult<T extends SaveRequest> = T extends { kind: "done" }
  ? Awaited<ReturnType<typeof saveDone>>
  : T extends { kind: "actual" }
    ? Awaited<ReturnType<typeof saveActual>>
    : BudgetSettingsFormState;
const View = createContext<{
  data: SavedData;
  save: <T extends SaveRequest>(
    tripId: string,
    request: T,
  ) => Promise<SaveResult<T>>;
} | null>(null);

export function SavedView({
  tripId,
  scope,
  revision,
  children,
}: {
  tripId: string;
  scope: string;
  revision: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const displayed = useRef(revision);
  useLayoutEffect(() => {
    displayed.current = revision;
  }, [revision]);
  const pending = useRef(Promise.resolve());
  const [state, setState] = useState<{ revision: string; data: SavedData }>({
    revision,
    data: null,
  });
  if (state.revision !== revision) setState({ revision, data: null });
  const [flight] = useState(refreshFlight);
  useLayoutEffect(() => {
    function refresh() {
      if (document.visibilityState !== "visible") return;
      const writes = pending.current;
      void flight.run(async (signal) => {
        await writes;
        if (signal.aborted) return;
        try {
          const response = await fetch(
            `/api/trips/${encodeURIComponent(tripId)}/snapshot`,
            {
              signal,
              credentials: "same-origin",
              cache: "no-store",
              redirect: "error",
            },
          );
          const patch: SavedData = response.ok ? await response.json() : null;
          if (signal.aborted) return;
          if (!patch || patch.scope !== scope) router.refresh();
          else
            setState((current) =>
              current.revision === revision
                ? { revision, data: patch }
                : current,
            );
        } catch {
          if (!signal.aborted) router.refresh();
        }
      });
    }
    document.addEventListener("visibilitychange", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      flight.invalidate();
    };
  }, [flight, revision, scope, tripId, router]);
  // 같은 화면의 저장은 서버에서 처리되는 순서대로 적용한다. 실패한 쓰기를 자동 재전송하지 않는다.
  function save<T extends SaveRequest>(tripId: string, request: T) {
    flight.invalidate();
    const body = JSON.stringify(
      request.kind === "settings"
        ? { ...Object.fromEntries(request.form), kind: "settings" }
        : request,
    );
    const task = pending.current.then(async (): Promise<SaveResult<T>> => {
      const response = await fetch(
        `/api/trips/${encodeURIComponent(tripId)}/save`,
        {
          method: "POST",
          credentials: "same-origin",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body,
        },
      );
      if (!response.ok) {
        if (response.status === 401 || response.status === 404)
          router.refresh();
        throw new Error("Trip save failed");
      }
      const result = await response.json();
      if (
        displayed.current !== revision ||
        result.refresh ||
        ("patch" in result && result.patch?.scope !== scope)
      ) {
        router.refresh();
      } else if (result.patch) {
        setState((current) =>
          current.revision === revision
            ? { revision, data: result.patch }
            : current,
        );
      }
      return result;
    });
    pending.current = task.then(
      () => {},
      () => {},
    );
    return task;
  }
  return <View value={{ data: state.data, save }}>{children}</View>;
}
export function useSavedView() {
  const view = useContext(View);
  if (!view) throw new Error("Missing SavedView");
  return view;
}
