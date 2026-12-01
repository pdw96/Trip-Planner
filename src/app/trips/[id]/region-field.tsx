"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { errorTextClass, fieldClass, quietButtonClass } from "@/app/ui/styles";
import type { RegionIds } from "@/lib/region-ids";
import type { RegionOption } from "@/lib/regions";
import { loadRegionOptionsAction } from "../place-actions";

// 장소 고치기 양식의 "지역" 칸(#133). 처음에는 지금 지역 이름과 [바꾸기]만 보이고, 펼치면 나라 → 도 → (한국 도이면) 시군을 고른다.
// 접힌 동안에는 이름 있는 입력칸이 없어 지역을 보내지 않는다(서버는 지역을 그대로 둔다). 목록은 서버가 고른 나라 것만 준다.

type Options = {
  countries: RegionOption[];
  regions: (RegionOption & { cities: RegionOption[] })[];
};

export function RegionField({
  label,
  region,
  error,
}: {
  label: string;
  region: RegionIds;
  error: string | undefined;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [pick, setPick] = useState<RegionIds>(region);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const idPrefix = useId();

  // React 는 action 이 끝난 뒤 양식을 reset 해 제어 select 를 첫 항목으로 돌린다(country-field.tsx 와 같은 문제, #100).
  // 검증 오류 뒤 다시 저장해도 고른 지역이 빠지지 않게, reset 직후 select 들의 값을 되돌린다.
  const boxRef = useRef<HTMLDivElement>(null);
  const pickRef = useRef(pick);
  useLayoutEffect(() => {
    pickRef.current = pick;
  });
  useEffect(() => {
    const form = boxRef.current?.closest("form");
    if (!form) return;
    function restore() {
      queueMicrotask(() => {
        const box = boxRef.current;
        if (!box) return;
        const values: Record<string, string | null> = {
          countryPlaceId: pickRef.current.countryPlaceId,
          regionPlaceId: pickRef.current.regionPlaceId,
          cityPlaceId: pickRef.current.cityPlaceId,
        };
        for (const select of box.querySelectorAll("select")) {
          select.value = values[select.name] ?? "";
        }
      });
    }
    form.addEventListener("reset", restore);
    return () => form.removeEventListener("reset", restore);
  }, []);

  function load(countryPlaceId: string | null, next: RegionIds) {
    startTransition(async () => {
      const result = await loadRegionOptionsAction(countryPlaceId).catch(
        () => null,
      );
      if (!result) {
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      setOptions(result);
      setPick(next);
    });
  }

  const cities =
    options?.regions.find((r) => r.id === pick.regionPlaceId)?.cities ?? [];

  return (
    <div ref={boxRef} className="flex flex-col gap-1.5">
      <span id={`${idPrefix}-label`} className="text-sm font-medium">
        지역
      </span>
      {options === null ? (
        <div className="flex items-center gap-2">
          <span className="text-[15px]">{label}</span>
          <button
            type="button"
            className={quietButtonClass}
            disabled={pending}
            onClick={() => load(region.countryPlaceId, region)}
          >
            {pending ? "불러오는 중…" : "바꾸기"}
          </button>
        </div>
      ) : (
        <fieldset
          aria-labelledby={`${idPrefix}-label`}
          className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
        >
          <select
            aria-label="나라"
            name="countryPlaceId"
            value={pick.countryPlaceId ?? ""}
            disabled={pending}
            className={`min-w-0 flex-1 ${fieldClass}`}
            onChange={(e) => {
              const countryPlaceId = e.target.value || null;
              load(countryPlaceId, {
                countryPlaceId,
                regionPlaceId: null,
                cityPlaceId: null,
              });
            }}
          >
            <option value="">나라</option>
            {options.countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="도·지역"
            name="regionPlaceId"
            value={pick.regionPlaceId ?? ""}
            disabled={pending}
            className={`min-w-0 flex-1 ${fieldClass}`}
            onChange={(e) =>
              setPick({
                ...pick,
                regionPlaceId: e.target.value || null,
                cityPlaceId: null,
              })
            }
          >
            <option value="">지역</option>
            {options.regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {cities.length > 0 && (
            <select
              aria-label="시·군"
              name="cityPlaceId"
              value={pick.cityPlaceId ?? ""}
              disabled={pending}
              className={`min-w-0 flex-1 ${fieldClass}`}
              onChange={(e) =>
                setPick({ ...pick, cityPlaceId: e.target.value || null })
              }
            >
              <option value="">시·군</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </fieldset>
      )}
      {loadFailed && (
        <p role="alert" className={errorTextClass}>
          지역 목록을 불러오지 못했어요. 다시 해 주세요.
        </p>
      )}
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
      {options !== null && (
        <p className="text-[12px] text-sub">
          지역 데이터: Natural Earth · 통계청 SGIS 행정동 경계(공공누리 제1유형,
          가공: vuski/admdongkor, CC BY 4.0)
        </p>
      )}
    </div>
  );
}
