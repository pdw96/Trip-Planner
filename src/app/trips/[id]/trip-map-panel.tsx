"use client";

import { APIProvider } from "@vis.gl/react-google-maps";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  emptyStateClass,
  errorTextClass,
  fieldClass,
  sectionTitleClass,
} from "@/app/ui/styles";
import { formatDistance, sortByDistance } from "@/lib/geo";
import {
  legDirectionsUrl,
  legText,
  type NaverRule,
  naverOrigin,
  opensNaver,
} from "@/lib/leg-display";
import { lodgingStartDays } from "@/lib/lodging-days";
import { splitByScheduled } from "@/lib/place-groups";
import { type PlaceProvider, placeSearchAvailable } from "@/lib/trip-kind";
import type { DayRouteResult } from "../day-route-loader";
import { SAVE_FAILED } from "../messages";
import { setTripBaseAction } from "../place-actions";
import { DayLegs, type LegRow } from "./day-legs";
import { useDayRoute } from "./day-route-store";
import { KakaoMapCanvas } from "./kakao-map-canvas";
import type { MapLine, MapPin } from "./map-pin";
import {
  CATEGORY_ICONS,
  circled,
  lodgingFirst,
  type PanelDay,
  type PanelPlace,
} from "./map-types";
import { PlaceAddForm } from "./place-add-form";
import { usePlaceProvider } from "./place-provider";
import { PlaceRow } from "./place-row";
import { useSelectedDay } from "./selected-day";
import { TripMapCanvas } from "./trip-map-canvas";

// 여행 화면의 지도 칸과 "가 볼 곳"(§5.1). 고른 날([전체] + N일차, 날짜 줄이 정함 ./selected-day), 기준점, 구간 목록, 장소 목록을 묶는다.
// 데이터는 map-section(서버)이 준비한다. 구간 이동 정보는 N일차 탭을 열 때만 페이지 저장소(./day-route-store)로 묻고
// ([전체]·열지 않은 날은 묻지 않는다, §5.3), 기다리는 동안 서버가 넘긴 동선으로 직선 거리와 점선을 보인다.
// Server Action 으로 묻지 않는 까닭: Server Action 은 하나씩 차례로 보내져 저장이 Google 응답을 기다린다(#39).

type Maps = { browserKey: string; mapId: string };

type Props = {
  tripId: string;
  places: PanelPlace[];
  days: PanelDay[];
  overviewBaseIds: string[];
  defaultOverviewBaseId: string | null;
  // 없으면 지도·장소 검색 대신 "지도를 쓸 수 없어요"(§3.3). 카카오면 늘 null.
  maps: Maps | null;
  // 국내 여행(카카오)의 지도(#287 ②). 카카오 기능이 꺼졌거나 JavaScript 키가 없으면 null("지도를 쓸 수 없어요"). Google 여행은 늘 null.
  kakaoMap: { jsKey: string } | null;
  // 장소마다 네이버 지도로 열지(#36, #134).
  naverMap: NaverRule;
  // 모두의 것을 고칠 수 없음(= !trip.canEdit: 떼어 낸 기록 #103 은 장소·기준점이 사본, 보기만 #104 는 권한이 없음).
  // 장소 넣기·고치기·지우기·기준점 정하기를 그리지 않는다(보기는 그대로).
  readOnly: boolean;
};

const ERROR_VISIBLE_MS = 4000;

// N일차 기준점으로 고른 값. 저장 중이거나, 저장됐지만 서버가 새로 그린 값이 아직 오지 않은 동안 이 값을 보인다.
type BaseChoice = { value: string | null; saving: boolean };

export function TripMapPanel(props: Props) {
  // 장소 공급자(#287)는 여행 화면 위쪽의 PlaceProviderScope(page.tsx)에서 읽는다.
  const { provider, kakaoSearch } = usePlaceProvider();
  // 장소 넣기는 검색으로만 고르므로 검색을 쓸 수 없으면(카카오 꺼짐, Google 브라우저 키 없음) 넣기 칸을 그리지 않는다.
  const searchable = placeSearchAvailable(provider, {
    kakaoSearch,
    googleKey: props.maps !== null,
  });
  const body = (
    <PanelBody {...props} provider={provider} searchable={searchable} />
  );
  // 국내 여행(카카오)은 Google 지도 스크립트를 불러오지 않는다(map-section 도 maps 를 null 로 넘긴다).
  if (provider === "kakao" || !props.maps) return body;
  return (
    <APIProvider apiKey={props.maps.browserKey} language="ko">
      {body}
    </APIProvider>
  );
}

function PanelBody({
  tripId,
  places,
  days,
  overviewBaseIds,
  defaultOverviewBaseId,
  provider,
  searchable,
  maps,
  kakaoMap,
  naverMap,
  readOnly,
}: Props & { provider: PlaceProvider; searchable: boolean }) {
  const { selected, reselectCount } = useSelectedDay();
  const [overviewBaseId, setOverviewBaseId] = useState(defaultOverviewBaseId);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ placeId: string; seq: number } | null>(
    null,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [scheduledOpen, setScheduledOpen] = useState(false);
  // 고치는 중인 장소가 고치기를 연 때의 묶음. 그사이 일정이 바뀌어도 줄이 다른 목록으로 옮겨 가 다시 마운트되면
  // 쓰던 내용이 사라지므로, 고치기가 끝날 때까지 그 묶음에 둔다.
  const [editingScheduled, setEditingScheduled] = useState(false);
  const scheduledListId = useId();
  const mapRef = useRef<HTMLDivElement>(null);
  // 날짜별로 고른 기준점. 고르기 칸은 탭마다 새로 그려지므로(key) 고른 값은 여기 둔다(#39).
  const [baseChoices, setBaseChoices] = useState<Record<string, BaseChoice>>(
    {},
  );
  const [baseError, setBaseError] = useState<{ date: string } | null>(null);

  // 화면을 떠날 때 열린 고치기 칸과 강조를 닫는다(Activity 보관, docs/status.md).
  useLayoutEffect(
    () => () => {
      setEditingId(null);
      setHighlightedId(null);
    },
    [],
  );

  // 삭제 확인 창이 볼 날별 숙소: 고르기 칸이 보이는 값(저장 중이거나 서버 값이 아직 오지 않은 고른 값)과 같게(#118).
  const shownNights = useMemo(
    () =>
      days.map((d) => ({
        dayNumber: d.dayNumber,
        hasNight: d.hasNight,
        nightBaseId: baseChoices[d.date]
          ? baseChoices[d.date].value
          : d.nightBaseId,
      })),
    [days, baseChoices],
  );

  const placesById = useMemo(
    () => new Map(places.map((p) => [p.id, p])),
    [places],
  );
  // 저장이 끝난 고른 값은 서버 값이 따라오면 내려놓는다. 그 날이 없어졌거나 고른 장소가 지워졌어도 내려놓는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 서버 값이 저장보다 먼저 와도 저장이 끝난 뒤 다시 보도록 baseChoices 도 지켜본다
  useEffect(() => {
    setBaseChoices((prev) => {
      let next: Record<string, BaseChoice> | null = null;
      for (const [date, choice] of Object.entries(prev)) {
        if (choice.saving) continue;
        const serverDay = days.find((d) => d.date === date);
        const serverBase = serverDay?.nightBaseId;
        const placeGone =
          choice.value !== null && !placesById.has(choice.value);
        if (
          serverDay === undefined ||
          !serverDay.hasNight ||
          serverBase === choice.value ||
          placeGone
        ) {
          next ??= { ...prev };
          delete next[date];
        }
      }
      return next ?? prev;
    });
  }, [days, placesById, baseChoices]);

  useEffect(() => {
    if (!baseError) return;
    const timer = setTimeout(() => setBaseError(null), ERROR_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [baseError]);

  // 바꾸면 바로 보이고 저장한다. 실패하면 서버 값으로 돌아가고 문구를 보인다.
  // 저장되면 화면이 새로 그려지고, 동선 모양이 바뀌었으면 useDayRoute 가 구간 정보를 다시 묻는다.
  async function chooseBase(date: string, value: string | null) {
    setBaseError(null);
    setBaseChoices((prev) => ({ ...prev, [date]: { value, saving: true } }));
    const ok = await setTripBaseAction(tripId, date, value).then(
      (result) => result.ok,
      () => false,
    );
    setBaseChoices((prev) => {
      const next = { ...prev };
      if (ok) next[date] = { value, saving: false };
      else delete next[date];
      return next;
    });
    if (!ok) setBaseError({ date });
  }

  // 고른 날은 저장소가 여행 기간 안으로 맞춰 준다. 그날이 패널 데이터에 아직 없으면(서버 값이 늦음) [전체]로 그린다.
  const day =
    selected === "all" ? null : (days.find((d) => d.date === selected) ?? null);
  const { result: routeResult, reload } = useDayRoute(
    day?.date ?? null,
    day?.signature ?? "",
    (day?.legs.length ?? 0) > 0,
    day !== null,
  );

  // 고른 날이 바뀌면 강조를 지운다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 고른 날이 바뀔 때만 지운다
  useEffect(() => {
    setHighlightedId(null);
  }, [selected]);

  // 같은 날을 다시 고르면 다시 묻는다(구간 정보는 저장하지 않는다, §3.2). 다시 그려질 때(Activity 로 돌아옴)
  // 묻지 않도록 이미 처리한 횟수를 기억한다.
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const handledReselect = useRef(reselectCount);
  useEffect(() => {
    if (reselectCount === handledReselect.current) return;
    handledReselect.current = reselectCount;
    reloadRef.current();
  }, [reselectCount]);

  // [전체] 보기의 기준점(저장하지 않는 화면 상태). 후보에서 사라졌으면(장소 삭제) 없음으로 본다.
  const overviewBase =
    overviewBaseId !== null && overviewBaseIds.includes(overviewBaseId)
      ? (placesById.get(overviewBaseId) ?? null)
      : null;
  const overviewBaseCoords =
    overviewBase && overviewBase.lat !== null && overviewBase.lng !== null
      ? { lat: overviewBase.lat, lng: overviewBase.lng }
      : null;

  // 그날 보기에는 그날 동선의 잔뼈 장소도 더한다(§5.7). "가 볼 곳"·[전체]는 places 그대로.
  const dayPlacesById = useMemo(
    () =>
      day && day.bonePlaces.length > 0
        ? new Map([
            ...placesById,
            ...day.bonePlaces.map((p) => [p.id, p] as const),
          ])
        : placesById,
    [day, placesById],
  );

  const view = day
    ? dayView(day, dayPlacesById, routeResult)
    : overviewView(places, overviewBase?.id ?? null, overviewBaseCoords);
  // 가 볼 곳 목록은 [전체]에서만 보이므로(§5.4.1) 늘 [전체] 보기의 핀을 찾는다.
  // 포커스는 FocusPin 이 그 핀으로 적용한다. 좌표가 없으면 강조만 한다.
  // 지도가 위 날짜 줄·아래 예산 줄에 가려 다 보이지 않으면 지도 쪽으로 스크롤한다(#236). 다 보이면 그대로 둔다.
  function showOnMap(placeId: string) {
    setHighlightedId(placeId);
    setFocus((f) => ({ placeId, seq: (f?.seq ?? 0) + 1 }));
    if (mapRef.current) scrollIntoViewIfCovered(mapRef.current);
  }

  const fitKey = `${day?.date ?? "all"}|${view.pins.map((p) => p.key).join(",")}`;

  // 전체 보기에서 기준점이 있으면 가까운 순과 거리, 아니면 넣은 순서.
  const listed: { place: PanelPlace; distance: string | null }[] =
    !day && overviewBase && overviewBaseCoords
      ? sortByDistance(places, overviewBaseCoords).map(({ item, meters }) => ({
          place: item,
          distance:
            item.id === overviewBase.id
              ? "기준"
              : meters === null
                ? null
                : formatDistance(meters),
        }))
      : places.map((place) => ({ place, distance: null }));

  // 가 볼 곳은 일정 미지정 · 접힌 일정 지정으로 나눈다(#210). [전체]에서 지도 핀으로 접힌 장소를 고르면 펼친다.
  // 나누기는 place.scheduled(보이는 일정의 일차 또는 남의 나만 일정)를 본다. 고치는 중인 장소는 고치기를 연 때의 묶음을 따른다.
  const { unscheduled, scheduled } = splitByScheduled(listed, ({ place }) =>
    place.id !== editingId ? place.scheduled : editingScheduled,
  );

  function onPinClick(placeId: string) {
    setHighlightedId(placeId);
    if (day === null && scheduled.some(({ place }) => place.id === placeId)) {
      setScheduledOpen(true);
    }
  }

  function renderRows(rows: typeof listed) {
    return (
      <ul className="flex flex-col divide-y divide-rule">
        {rows.map(({ place, distance }) => (
          <PlaceRow
            key={place.id}
            tripId={tripId}
            place={place}
            lodgingDays={lodgingStartDays(shownNights, place.id)}
            highlighted={place.id === highlightedId}
            distance={distance}
            editing={editingId === place.id}
            onEdit={() => {
              setEditingId(place.id);
              setEditingScheduled(place.scheduled);
            }}
            onCloseEdit={() =>
              setEditingId((current) => (current === place.id ? null : current))
            }
            onShowOnMap={
              (provider === "kakao" ? kakaoMap : maps)
                ? () => showOnMap(place.id)
                : null
            }
            naverMap={naverMap}
            readOnly={readOnly}
          />
        ))}
      </ul>
    );
  }

  return (
    <>
      <section aria-labelledby="map-heading" className="flex flex-col gap-4">
        <h2 id="map-heading" className={sectionTitleClass}>
          지도
        </h2>
        {provider === "kakao" ? (
          kakaoMap ? (
            <div
              ref={mapRef}
              className="flex scroll-mt-24 scroll-mb-24 flex-col gap-2"
            >
              <KakaoMapCanvas
                appKey={kakaoMap.jsKey}
                pins={view.pins}
                lines={view.lines}
                fitKey={fitKey}
                highlightedId={highlightedId}
                focus={focus}
                onPinClick={onPinClick}
              />
              <KakaoSourceLine />
            </div>
          ) : (
            <p className="text-sm text-sub">지도를 쓸 수 없어요.</p>
          )
        ) : maps ? (
          <div
            ref={mapRef}
            className="flex scroll-mt-24 scroll-mb-24 flex-col gap-2"
          >
            <TripMapCanvas
              mapId={maps.mapId}
              pins={view.pins}
              lines={view.lines}
              fitKey={fitKey}
              highlightedId={highlightedId}
              focus={focus}
              onPinClick={onPinClick}
            />
            <GoogleTermsLine />
          </div>
        ) : (
          <p className="text-sm text-sub">지도를 쓸 수 없어요.</p>
        )}
        {day ? (
          <div className="flex flex-col gap-3">
            {(!readOnly && day.hasNight && places.length > 0) ||
            day.morningBaseId !== null ? (
              <div className="flex flex-col gap-1">
                {!readOnly && day.hasNight && places.length > 0 && (
                  <DayBasePicker
                    key={day.date}
                    day={day}
                    places={places}
                    value={
                      baseChoices[day.date]
                        ? baseChoices[day.date].value
                        : day.nightBaseId
                    }
                    saving={baseChoices[day.date]?.saving ?? false}
                    error={baseError?.date === day.date ? SAVE_FAILED : null}
                    onChange={(value) => void chooseBase(day.date, value)}
                  />
                )}
                <MorningLine
                  place={
                    day.morningBaseId === null
                      ? undefined
                      : placesById.get(day.morningBaseId)
                  }
                />
              </div>
            ) : null}
            {/* 번호 장소가 없을 때의 문구. 위치 정보 문구는 좌표가 없어 빠진 장소가 있을 때만 — 일정 없이 숙소만
                옮기는 날(A → B, #91)은 구간 목록과 함께 보인다. 고른 장소가 없다는 문구는 구간도 없을 때만. */}
            {day.stops.length === 0 &&
              (day.unlocatedCount > 0 || day.legs.length === 0) && (
                <p className="text-sm text-sub">
                  {day.unlocatedCount > 0
                    ? "고른 장소의 위치 정보가 없어요"
                    : "이 날 일정에 고른 장소가 없어요"}
                </p>
              )}
            {(day.stops.length > 0 || day.legs.length > 0) && (
              <DayLegs
                dayNumber={day.dayNumber}
                rows={legRows(
                  day,
                  dayPlacesById,
                  routeResult,
                  naverMap,
                  provider,
                )}
                notices={routeResult?.ok ? routeResult.notices : []}
                naverMap={naverMap}
              />
            )}
          </div>
        ) : (
          overviewBaseIds.length > 0 && (
            <OverviewBasePicker
              candidates={lodgingFirst(
                overviewBaseIds
                  .map((id) => placesById.get(id))
                  .filter((p): p is PanelPlace => p !== undefined),
              )}
              value={overviewBase?.id ?? null}
              onChange={setOverviewBaseId}
            />
          )
        )}
      </section>

      {/* 가 볼 곳은 [전체]에서만(§5.4.1). 감출 때도 그려 열린 고치기 칸이 남게 한다. */}
      <section
        aria-labelledby="places-heading"
        hidden={day !== null}
        className="flex flex-col gap-4"
      >
        <h2 id="places-heading" className={sectionTitleClass}>
          가 볼 곳
        </h2>
        {searchable && !readOnly && <PlaceAddForm tripId={tripId} />}
        {listed.length === 0 ? (
          <div className={emptyStateClass}>
            <p className="text-sm text-sub">아직 넣은 장소가 없어요</p>
          </div>
        ) : (
          // 일정 지정 장소가 생기거나 없어져도 미지정 목록의 자리(부모)는 그대로 둔다. 바뀌면 줄이 다시 마운트돼 열린 고치기 칸이 비워진다.
          <>
            <div className="flex flex-col gap-1">
              {scheduled.length > 0 && (
                <h3 className="text-sm font-medium text-sub">일정 미지정</h3>
              )}
              {unscheduled.length > 0 ? (
                renderRows(unscheduled)
              ) : (
                <p className="py-2 text-sm text-sub">
                  일정 미지정 장소가 없어요
                </p>
              )}
            </div>
            {scheduled.length > 0 && (
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  aria-expanded={scheduledOpen}
                  aria-controls={scheduledListId}
                  onClick={() => setScheduledOpen((open) => !open)}
                  className="flex items-center gap-1 self-start rounded-[8px] py-1 pr-2 text-sm font-medium text-sub hover:text-foreground"
                >
                  <span aria-hidden="true">{scheduledOpen ? "▾" : "▸"}</span>
                  일정 지정 {scheduled.length}곳
                </button>
                <div id={scheduledListId} hidden={!scheduledOpen}>
                  {renderRows(scheduled)}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}

// 요소가 화면의 가리지 않는 곳(scroll-margin 위아래를 뺀 곳)에 다 들어 있지 않으면 그 위 끝으로 스크롤한다.
// 여백은 요소의 scroll-margin 이 정한다(위 날짜 줄·아래 예산 줄 높이). 움직임 줄이기 설정이면 바로 옮긴다.
function scrollIntoViewIfCovered(element: HTMLElement) {
  const style = getComputedStyle(element);
  const top = Number.parseFloat(style.scrollMarginTop) || 0;
  const bottom = Number.parseFloat(style.scrollMarginBottom) || 0;
  const rect = element.getBoundingClientRect();
  if (rect.top >= top && rect.bottom <= window.innerHeight - bottom) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({
    block: "start",
    behavior: reduce ? "auto" : "smooth",
  });
}

// --- 보기 만들기 ---

function positionOf(place: PanelPlace | undefined) {
  return place && place.lat !== null && place.lng !== null
    ? { lat: place.lat, lng: place.lng }
    : null;
}

// 서버가 준 구간 결과 중 이 뼈대 구간과 같은 장소 쌍인 것(동선이 그 사이 바뀌었으면 없음).
function matchedLeg(
  result: DayRouteResult | null,
  index: number,
  fromId: string,
  toId: string,
) {
  if (!result?.ok) return null;
  const leg = result.legs[index];
  return leg && leg.fromId === fromId && leg.toId === toId ? leg : null;
}

function dayView(
  day: PanelDay,
  placesById: Map<string, PanelPlace>,
  result: DayRouteResult | null,
): { pins: MapPin[]; lines: MapLine[] } {
  const pins: MapPin[] = [];
  // 같은 장소를 두 번 들르면 핀 하나에 번호를 함께("1·3").
  const numbers = new Map<string, number[]>();
  for (const stop of day.stops) {
    numbers.set(stop.placeId, [
      ...(numbers.get(stop.placeId) ?? []),
      stop.number,
    ]);
  }
  // 시작 숙소(전날 밤)와 끝 숙소(그날 밤). 같으면 하나(#91). 그날 중간에 숙소에 들르면 그 번호 핀이 숙소를
  // 함께 보인다(🏨 2). 숙소 핀을 따로 그리면 같은 자리에 겹쳐 하나가 가려진다(#120).
  const lodgings = new Set(day.routeBaseIds);
  for (const baseId of day.routeBaseIds) {
    if (numbers.has(baseId)) continue;
    const base = placesById.get(baseId);
    const basePosition = positionOf(base);
    if (!base || !basePosition) continue;
    pins.push({
      key: `base:${base.id}`,
      placeId: base.id,
      position: basePosition,
      text: CATEGORY_ICONS.lodging,
      kind: "base",
      title: `숙소: ${base.label}`,
      dayNumber: null,
    });
  }
  for (const [placeId, nums] of numbers) {
    const place = placesById.get(placeId);
    const position = positionOf(place);
    if (!place || !position) continue;
    const lodging = lodgings.has(placeId);
    pins.push({
      key: `stop:${placeId}`,
      placeId,
      position,
      text: lodging
        ? `${CATEGORY_ICONS.lodging} ${nums.join("·")}`
        : nums.join("·"),
      kind: "stop",
      title: lodging
        ? `${nums.join("·")}. 숙소: ${place.label}`
        : `${nums.join("·")}. ${place.label}`,
      dayNumber: day.dayNumber,
    });
  }

  const lines: MapLine[] = [];
  day.legs.forEach((leg, i) => {
    const from = positionOf(placesById.get(leg.fromId));
    const to = positionOf(placesById.get(leg.toId));
    if (!from || !to) return;
    const server = matchedLeg(result, i, leg.fromId, leg.toId);
    const encodedPath =
      server?.result.kind === "transit"
        ? server.result.transit.polyline
        : server?.result.kind === "walk"
          ? server.result.walk.polyline
          : null;
    lines.push(
      encodedPath
        ? {
            key: `leg:${i}:route`,
            style: "route",
            path: [from, to],
            encodedPath,
            dayNumber: day.dayNumber,
          }
        : {
            key: `leg:${i}:straight`,
            style: "straight",
            path: [from, to],
            dayNumber: day.dayNumber,
          },
    );
  });
  return { pins, lines };
}

function overviewView(
  places: PanelPlace[],
  baseId: string | null,
  baseCoords: { lat: number; lng: number } | null,
): { pins: MapPin[]; lines: MapLine[] } {
  const pins: MapPin[] = [];
  const lines: MapLine[] = [];
  for (const place of places) {
    const position = positionOf(place);
    if (!position) continue;
    const isBase = place.id === baseId;
    pins.push({
      key: `place:${place.id}`,
      placeId: place.id,
      position,
      text: CATEGORY_ICONS[place.category],
      kind: isBase ? "base" : "place",
      title: isBase ? `가까운 순 기준: ${place.label}` : place.label,
      dayNumber: null,
    });
    if (baseCoords && !isBase) {
      lines.push({
        key: `from-base:${place.id}`,
        style: "faint",
        path: [baseCoords, position],
        dayNumber: null,
      });
    }
  }
  return { pins, lines };
}

// 숙소(시작·끝)는 🏨, 들르는 장소는 ①② 순서. 번호는 buildDayRoute 와 같이 기준점이 아닌 점을 차례로 센다.
function legRows(
  day: PanelDay,
  placesById: Map<string, PanelPlace>,
  result: DayRouteResult | null,
  naverMap: NaverRule,
  provider: PlaceProvider,
): LegRow[] {
  if (day.legs.length === 0) return [];
  const points = [
    { id: day.legs[0].fromId, isBase: day.legs[0].fromIsBase },
    ...day.legs.map((leg) => ({ id: leg.toId, isBase: leg.toIsBase })),
  ];
  let count = 0;
  const markers = points.map((p) => (p.isBase ? "🏨" : circled(++count)));

  const rows: LegRow[] = [];
  day.legs.forEach((leg, i) => {
    const from = placesById.get(leg.fromId);
    const to = placesById.get(leg.toId);
    if (!from || !to) return;
    let text: string | null;
    if (result === null) {
      text = null;
    } else if (!result.ok) {
      text = legText({ kind: "failed" });
    } else {
      // 서버가 본 동선이 그 사이 바뀌어 맞는 구간이 없으면 실패와 같게 보인다(빈칸으로 두지 않는다).
      text =
        matchedLeg(result, i, leg.fromId, leg.toId)?.text ??
        legText({ kind: "failed" });
    }
    rows.push({
      key: `${i}:${leg.fromId}>${leg.toId}`,
      fromMarker: markers[i],
      toMarker: markers[i + 1],
      // 끝 숙소가 시작 숙소와 다를 수 있어 숙소에도 이름표를 붙인다(#91).
      toLabel: to.label,
      text,
      distanceText: leg.distanceText,
      directionsUrl: legDirectionsUrl(provider, from, to),
      naver: opensNaver(naverMap, to.id)
        ? {
            placeId: to.id,
            label: to.label,
            from: naverOrigin(naverMap, from.id, from.label),
          }
        : null,
    });
  });
  return rows;
}

// --- 작은 조각 ---

function GoogleTermsLine() {
  const linkClass = "underline hover:text-foreground";
  return (
    <p className="text-xs text-sub">
      지도·장소·길찾기 정보: Google 지도 ·{" "}
      <a
        href="https://maps.google.com/help/terms_maps/"
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        Google 지도 추가 약관
      </a>{" "}
      ·{" "}
      <a
        href="https://policies.google.com/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        Google 개인정보처리방침
      </a>
    </p>
  );
}

// 카카오 지도는 지도 위에 카카오 로고·저작권 표시를 스스로 그린다. 그 아래에 Google 칸처럼 출처 한 줄을 둔다.
function KakaoSourceLine() {
  return <p className="text-xs text-sub">지도·장소 정보: 카카오맵</p>;
}

const selectClass = `${fieldClass} h-8 w-auto max-w-full text-sm`;

// N일차 기준점. 고른 값·저장 중·실패 문구는 패널이 날짜별로 가진다(chooseBase).
function DayBasePicker({
  day,
  places,
  value,
  saving,
  error,
  onChange,
}: {
  day: PanelDay;
  places: PanelPlace[];
  value: string | null;
  saving: boolean;
  error: string | null;
  onChange: (placeId: string | null) => void;
}) {
  const id = useId();

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={id} className="text-sm font-medium">
          {day.dayNumber}일차 숙소
        </label>
        <select
          id={id}
          value={value ?? ""}
          onChange={(event) => onChange(event.target.value || null)}
          disabled={saving}
          className={selectClass}
        >
          <option value="">없음</option>
          {lodgingFirst(places).map((place) => (
            <option key={place.id} value={place.id}>
              {CATEGORY_ICONS[place.category]} {place.label}
            </option>
          ))}
        </select>
        <span className="text-xs text-sub">이 날부터 바뀌어요</span>
      </div>
      {error && (
        <p role="alert" className={errorTextClass}>
          {error}
        </p>
      )}
    </div>
  );
}

// 전날 밤 숙소에서 하루를 시작한다는 한 줄(#91). 마지막 날은 고르기 칸 없이 이 줄만.
function MorningLine({ place }: { place: PanelPlace | undefined }) {
  if (!place) return null;
  return (
    <p className="text-xs text-sub">
      아침엔 {CATEGORY_ICONS[place.category]} {place.label}에서 출발
    </p>
  );
}

// [전체] 보기의 가까운 순 기준. 저장하지 않는다(§5.5). 일정 동선의 기준점(N일차 탭)과 헷갈리지 않게 이름을 달리한다(#44).
function OverviewBasePicker({
  candidates,
  value,
  onChange,
}: {
  candidates: PanelPlace[];
  value: string | null;
  onChange: (placeId: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        가까운 순 기준
      </label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
        className={selectClass}
      >
        <option value="">없음</option>
        {candidates.map((place) => (
          <option key={place.id} value={place.id}>
            {CATEGORY_ICONS[place.category]} {place.label}
          </option>
        ))}
      </select>
      <span className="text-xs text-sub">
        고르면 가까운 순으로 보여요. 일정 동선의 숙소는 N일차 탭에서 정해요.
      </span>
    </div>
  );
}
