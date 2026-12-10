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
// 지역을 보내는 것은 펼쳐서 처음과 다른 값을 골랐을 때뿐이다(이름 있는 입력칸이 그때만 생긴다).
// 그 밖에는 서버가 지역을 그대로 둔다. [그대로 두기]로 다시 접는다. 목록은 서버가 고른 나라 것만 준다.
// 처음 값이 목록에 그대로 보이면 [이 지역이 맞아요]를 보인다. 누르고 저장하면 ID 는 바꾸지 않고 사람이 확인한 지역으로 표시한다
// (#109: 네이버 검색어의 지역 이름은 사람이 고른 지역에만 붙는데, 자동 지역이 이미 맞으면 같은 값을 다시 고를 수 없었다).
// 확인은 분명한 누르기로만 한다(펼쳐 보기만 하고 저장하면 자동 지역 그대로). 본 ID 를 함께 보내 서버가 그 값일 때만 바꾼다.

type Options = {
  countries: RegionOption[];
  regions: (RegionOption & { cities: RegionOption[] })[];
};

const FIELDS = ["countryPlaceId", "regionPlaceId", "cityPlaceId"] as const;

function sameIds(a: RegionIds, b: RegionIds): boolean {
  return FIELDS.every((k) => a[k] === b[k]);
}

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
  const [confirmed, setConfirmed] = useState(false);
  const [pending, startTransition] = useTransition();
  const idPrefix = useId();
  // 나라를 빨리 여러 번 바꾸면 늦게 온 목록은 버린다.
  const latestLoad = useRef(0);

  // React 는 action 이 끝난 뒤 양식을 reset 해 제어 select 를 첫 항목으로 돌린다(#100). 그래서 고른 값을 state 로 들고 있다가 되돌린다.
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
        for (const select of box.querySelectorAll("select")) {
          const field = select.dataset.field as keyof RegionIds | undefined;
          if (field) select.value = pickRef.current[field] ?? "";
        }
      });
    }
    form.addEventListener("reset", restore);
    return () => form.removeEventListener("reset", restore);
  }, []);

  function load(countryPlaceId: string | null) {
    const ticket = ++latestLoad.current;
    startTransition(async () => {
      const result = await loadRegionOptionsAction(countryPlaceId).catch(
        () => null,
      );
      if (ticket !== latestLoad.current) return;
      if (!result) {
        setLoadFailed(true);
        return;
      }
      setLoadFailed(false);
      setOptions(result);
    });
  }

  function collapse() {
    latestLoad.current++;
    setOptions(null);
    setPick(region);
    setLoadFailed(false);
    setConfirmed(false);
  }

  // 처음과 같은 값이면 보내지 않는다(출처가 'user' 로 굳거나 표에 없는 시군 ID 가 지워지지 않게).
  const name = (field: keyof RegionIds) =>
    sameIds(pick, region) ? undefined : field;
  // 다른 값을 고르면 확인은 의미가 없다(고른 값이 그대로 사람이 고른 지역으로 저장된다).
  useEffect(() => {
    if (!sameIds(pick, region)) setConfirmed(false);
  }, [pick, region]);
  // 불러오는 동안에는 새 나라의 도 목록이 아직 없으므로 비운다(그때 저장하면 "지역을 다시 골라 주세요").
  const regions = pending ? [] : (options?.regions ?? []);
  const cities = regions.find((r) => r.id === pick.regionPlaceId)?.cities ?? [];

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
            onClick={() => load(region.countryPlaceId)}
          >
            {pending ? "불러오는 중…" : "바꾸기"}
          </button>
        </div>
      ) : (
        <fieldset
          aria-labelledby={`${idPrefix}-label`}
          className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
        >
          <select
            aria-label="나라"
            data-field="countryPlaceId"
            name={name("countryPlaceId")}
            value={pick.countryPlaceId ?? ""}
            className={`min-w-0 flex-1 ${fieldClass}`}
            onChange={(e) => {
              const countryPlaceId = e.target.value || null;
              setPick({
                countryPlaceId,
                regionPlaceId: null,
                cityPlaceId: null,
              });
              load(countryPlaceId);
            }}
          >
            <option value="">나라</option>
            {options.countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {regions.length > 0 || pending ? (
            <select
              aria-label="도·지역"
              data-field="regionPlaceId"
              name={name("regionPlaceId")}
              value={pick.regionPlaceId ?? ""}
              className={`min-w-0 flex-1 ${fieldClass}`}
              onChange={(e) =>
                setPick({
                  ...pick,
                  regionPlaceId: e.target.value || null,
                  cityPlaceId: null,
                })
              }
            >
              <option value="">{pending ? "불러오는 중…" : "지역"}</option>
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          ) : (
            // 도가 없는 나라(싱가포르 등): 나라만 보낸다(서버가 "도 없음"을 받아들인다).
            name("regionPlaceId") && (
              <input type="hidden" name="regionPlaceId" value="" />
            )
          )}
          {cities.length > 0 && (
            <select
              aria-label="시·군"
              data-field="cityPlaceId"
              name={name("cityPlaceId")}
              value={pick.cityPlaceId ?? ""}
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
          {sameIds(pick, region) &&
            !pending &&
            // 시군은 따지지 않는다: 광역시의 시 ID 처럼 표에 없는 시군은 화면에 보이지 않고 네이버 검색어에도 쓰이지 않는다.
            regions.some((r) => r.id === region.regionPlaceId) &&
            (confirmed ? (
              <>
                <span className="text-sm text-sub">✓ 확인함</span>
                <input type="hidden" name="regionConfirm" value="1" />
                {FIELDS.map((f) => (
                  <input
                    key={f}
                    type="hidden"
                    name={`confirm.${f}`}
                    value={region[f] ?? ""}
                  />
                ))}
              </>
            ) : (
              <button
                type="button"
                className={quietButtonClass}
                onClick={() => setConfirmed(true)}
              >
                이 지역이 맞아요
              </button>
            ))}
          <button type="button" className={quietButtonClass} onClick={collapse}>
            그대로 두기
          </button>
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
