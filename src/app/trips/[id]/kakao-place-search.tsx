"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  errorTextClass,
  fieldClass,
  secondaryButtonClass,
} from "@/app/ui/styles";
import {
  KAKAO_PAGE_MAX,
  KAKAO_QUERY_MAX,
  type KakaoPlacesResponse,
} from "@/lib/kakao-local";
import type { PlaceCategory } from "@/lib/place-input";
import { PLACE_SEARCH_UNAVAILABLE } from "../messages";
import { categoryLabel, toCategory } from "./map-types";

// 국내 여행(#287)의 카카오 장소 검색칸. 브라우저는 카카오를 직접 부르지 않고 우리 Route Handler(./kakao-places)로 검색한다.
// 고르면 그 장소 id 와 그 결과가 나온 검색어·쪽을 넘긴다 — 넣을 때 서버가 같은 검색을 다시 불러 id 를 확인하고 좌표를 받는다.
// 저장은 부르는 쪽이 한다. <form> 안에서도 쓰도록 양식 요소 없이 엔터를 직접 받는다.
// 검색칸을 비우려면 부르는 쪽이 key 를 바꿔 새로 만든다.

export type KakaoSearchPick = {
  kakaoPlaceId: string;
  query: string;
  page: number;
  label: string;
  category: PlaceCategory;
};

type Result = {
  kakaoPlaceId: string;
  name: string;
  address: string;
  category: PlaceCategory;
  page: number;
};

type Search =
  | { state: "idle" }
  | { state: "loading"; query: string; results: Result[] }
  | {
      state: "done";
      query: string;
      results: Result[];
      page: number;
      isEnd: boolean;
      // [더 보기] 가 실패했다. 이미 보인 결과는 그대로 두고 그 아래 실패 글자를 보인다.
      moreFailed: boolean;
    }
  | { state: "failed" };

async function fetchPage(
  tripId: string,
  query: string,
  page: number,
): Promise<{ results: Result[]; isEnd: boolean } | null> {
  try {
    // 검색어는 주소가 아니라 본문으로 보낸다(요청 로그에 남지 않게).
    const res = await fetch(`/trips/${tripId}/kakao-places`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: query, page }),
      cache: "no-store",
    });
    const body = (await res.json()) as KakaoPlacesResponse;
    if (!res.ok || !body.ok) return null;
    return {
      results: body.places.map((p) => ({
        kakaoPlaceId: p.kakaoPlaceId,
        name: p.name,
        address: p.address,
        category: toCategory(p.category),
        page,
      })),
      isEnd: body.isEnd,
    };
  } catch {
    return null;
  }
}

export function KakaoPlaceSearch({
  tripId,
  onPick,
  ariaLabel = "장소 검색",
}: {
  tripId: string;
  onPick: (pick: KakaoSearchPick) => void;
  ariaLabel?: string;
}) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState<Search>({ state: "idle" });
  // 늦게 온 응답(그 사이 다시 검색, 화면을 떠남)은 버린다.
  const seq = useRef(0);
  const listId = useId();

  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );

  async function load(query: string, page: number, before: Result[]) {
    const mine = ++seq.current;
    setSearch({ state: "loading", query, results: before });
    const got = await fetchPage(tripId, query, page);
    if (mine !== seq.current) return;
    if (!got) {
      // 첫 검색이 실패하면 실패 글자만. [더 보기] 가 실패하면 앞 쪽까지의 결과를 두고 [더 보기] 로 다시 해 볼 수 있다
      // ([더 보기] 는 앞 쪽이 끝이 아니었을 때만 보이므로 isEnd 는 false).
      setSearch(
        page === 1
          ? { state: "failed" }
          : {
              state: "done",
              query,
              results: before,
              page: page - 1,
              isEnd: false,
              moreFailed: true,
            },
      );
      return;
    }
    // 쪽이 바뀌는 사이 결과 순서가 바뀌면 같은 장소가 두 번 올 수 있어 앞에 나온 것만 둔다.
    const seen = new Set(before.map((r) => r.kakaoPlaceId));
    setSearch({
      state: "done",
      query,
      results: [
        ...before,
        ...got.results.filter((r) => !seen.has(r.kakaoPlaceId)),
      ],
      page,
      isEnd: got.isEnd,
      moreFailed: false,
    });
  }

  function start() {
    const query = text.trim();
    if (query === "" || search.state === "loading") return;
    void load(query, 1, []);
  }

  function pick(result: Result, query: string) {
    seq.current++;
    setSearch({ state: "idle" });
    onPick({
      kakaoPlaceId: result.kakaoPlaceId,
      query,
      page: result.page,
      label: result.name,
      category: result.category,
    });
  }

  const shown =
    search.state === "done" || search.state === "loading" ? search : null;
  const failed =
    search.state === "failed" || (search.state === "done" && search.moreFailed);
  // 화면 읽기 프로그램에는 이 한 줄만 읽힌다(결과 목록 전체를 읽지 않게, 실패를 두 번 읽지 않게).
  const status = failed
    ? PLACE_SEARCH_UNAVAILABLE
    : search.state === "loading"
      ? "찾는 중…"
      : search.state === "done" && search.results.length === 0
        ? "검색 결과가 없어요."
        : "";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            start();
          }}
          maxLength={KAKAO_QUERY_MAX}
          placeholder="장소 검색 (카카오)"
          aria-label={ariaLabel}
          aria-controls={listId}
          className={`${fieldClass} min-w-0 flex-1`}
        />
        <button
          type="button"
          onClick={start}
          disabled={search.state === "loading"}
          className={secondaryButtonClass}
        >
          검색
        </button>
      </div>
      <div id={listId} className="flex flex-col gap-2">
        {shown && shown.results.length > 0 && (
          <ul className="flex flex-col divide-y divide-rule">
            {shown.results.map((result) => (
              <li key={result.kakaoPlaceId}>
                <button
                  type="button"
                  onClick={() => pick(result, shown.query)}
                  className="flex w-full flex-col items-start gap-0.5 rounded-[8px] px-2 py-2 text-left hover:bg-surface"
                >
                  <span className="font-medium break-words">{result.name}</span>
                  <span className="text-sm break-words text-sub">
                    {[categoryLabel(result.category), result.address]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p
          aria-live="polite"
          className={
            status === ""
              ? "sr-only"
              : failed
                ? errorTextClass
                : "text-sm text-sub"
          }
        >
          {status}
        </p>
        {shown?.state === "done" &&
          !shown.isEnd &&
          shown.page < KAKAO_PAGE_MAX && (
            <button
              type="button"
              onClick={() =>
                void load(shown.query, shown.page + 1, shown.results)
              }
              className={`${secondaryButtonClass} self-start`}
            >
              더 보기
            </button>
          )}
        {shown && <p className="text-xs text-sub">검색 결과 제공: 카카오</p>}
      </div>
    </div>
  );
}
