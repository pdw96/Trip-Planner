"use client";

import { type ComponentType, useLayoutEffect, useState } from "react";

// 실제로 열린 UI만 로드한다. 같은 모듈의 동시 요청은 합치고 닫힌 화면의 결과는 버린다.
export function onDemand<P extends object>(
  load: () => Promise<ComponentType<P>>,
  label: string,
) {
  let ready: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  function request() {
    pending ??= load().then(
      (component) => {
        ready = component;
        return component;
      },
      (error) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  }
  // biome-ignore lint/correctness/noComponentHookFactories: 모듈 최상위에서 한 번만 호출해 컴포넌트 참조가 유지된다.
  function Deferred(props: P) {
    const [View, setView] = useState(() => ready);
    const [failed, setFailed] = useState(false);
    useLayoutEffect(() => {
      if (View || failed) return;
      let current = true;
      request().then(
        (component) => {
          if (current) setView(() => component);
        },
        () => {
          if (current) setFailed(true);
        },
      );
      return () => {
        current = false;
      };
    }, [View, failed]);
    const Loaded = View ?? ready;
    if (Loaded) return <Loaded {...props} />;
    if (failed)
      return (
        <button type="button" onClick={() => setFailed(false)}>
          {label} 다시 불러오기
        </button>
      );
    return (
      <span role="status" className="text-sm text-sub">
        {label} 불러오는 중…
      </span>
    );
  }
  // 포커스나 포인터가 닿으면 요청을 앞당긴다. 실패하면 실제로 열 때 다시 시도한다.
  return Object.assign(Deferred, {
    preload: () => {
      void request().catch(() => {});
    },
  });
}
