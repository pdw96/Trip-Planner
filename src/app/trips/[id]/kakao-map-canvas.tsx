"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lineHex } from "@/lib/day-line";
import {
  KAKAO_DEFAULT_LEVEL,
  KAKAO_FIT_PADDING,
  KAKAO_SINGLE_PIN_LEVEL,
  kakaoSdkUrl,
} from "@/lib/kakao-map";
import { decodePolyline } from "@/lib/polyline";
import {
  FALLBACK_CENTER,
  type LatLngLiteral,
  type MapLine,
  type MapPin,
  PinBody,
  pinZIndex,
} from "./map-pin";

// 국내 여행(#287 ②)의 지도 그림: 카카오 지도 Web SDK 에 trip-map-canvas(Google)와 같은 핀·선·핀 맞추기·지도에서 보기를 그린다.
// 무엇을 그릴지는 trip-map-panel 이 정한다. SDK 는 이 칸이 처음 그려질 때 한 번 불러온다(페이지당 한 번).
// 국내 여행 화면만 이 칸을 그리고, 카카오 기능이 꺼졌거나 키가 없으면 그리지 않는다(map-section 의 kakaoMapConfig).

// --- SDK 에서 쓰는 만큼만 적은 모양(공식 타입 패키지가 없다) ---

type KakaoLatLng = object;
type KakaoMapObject = {
  setCenter(latlng: KakaoLatLng): void;
  setLevel(level: number): void;
  setBounds(
    bounds: KakaoLatLngBounds,
    top?: number,
    right?: number,
    bottom?: number,
    left?: number,
  ): void;
  panTo(latlng: KakaoLatLng): void;
  relayout(): void;
};
type KakaoLatLngBounds = { extend(latlng: KakaoLatLng): void };
type KakaoOverlay = { setMap(map: KakaoMapObject | null): void };
type KakaoCustomOverlay = KakaoOverlay & {
  setPosition(latlng: KakaoLatLng): void;
  setZIndex(zIndex: number): void;
};
type KakaoMapsApi = {
  load(callback: () => void): void;
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  LatLngBounds: new () => KakaoLatLngBounds;
  Map: new (
    container: HTMLElement,
    options: { center: KakaoLatLng; level: number },
  ) => KakaoMapObject;
  CustomOverlay: new (options: {
    position: KakaoLatLng;
    content: HTMLElement;
    clickable: boolean;
    xAnchor: number;
    yAnchor: number;
    zIndex: number;
  }) => KakaoCustomOverlay;
  Polyline: new (options: {
    path: KakaoLatLng[];
    strokeWeight: number;
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: "solid" | "shortdash";
  }) => KakaoOverlay;
};

declare global {
  interface Window {
    kakao?: { maps: KakaoMapsApi };
  }
}

// 페이지에 SDK 를 한 번만 넣는다. 실패하면(네트워크·키 거절) 다음에 다시 그릴 때 새로 시도한다.
let sdkPromise: Promise<KakaoMapsApi> | null = null;

function loadKakaoMaps(appKey: string): Promise<KakaoMapsApi> {
  sdkPromise ??= new Promise<KakaoMapsApi>((resolve, reject) => {
    const ready = () => {
      const maps = window.kakao?.maps;
      if (!maps) {
        reject(new Error("kakao maps sdk"));
        return;
      }
      maps.load(() => resolve(maps));
    };
    if (window.kakao?.maps) {
      ready();
      return;
    }
    const script = document.createElement("script");
    script.src = kakaoSdkUrl(appKey);
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      script.remove();
      reject(new Error("kakao maps sdk"));
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

// 카카오 지도는 어둡게 보기가 없어 선 색은 늘 밝게 보기 값이다(globals.css 밝게).
const FAINT_COLOR = "#6a707b";

type Ready = { api: KakaoMapsApi; map: KakaoMapObject };

export function KakaoMapCanvas({
  appKey,
  pins,
  lines,
  fitKey,
  highlightedId,
  focus,
  onPinClick,
}: {
  appKey: string;
  pins: MapPin[];
  lines: MapLine[];
  // 바뀌면 모든 핀이 들어오게 다시 맞춘다(탭 바꾸기, 핀 더하기·빼기).
  fitKey: string;
  highlightedId: string | null;
  // 목록에서 "지도에서 보기"를 누를 때마다 seq 가 바뀐다.
  focus: { placeId: string; seq: number } | null;
  onPinClick: (placeId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [failed, setFailed] = useState(false);
  const firstCenter = useRef(pins[0]?.position ?? FALLBACK_CENTER);

  // 지도는 한 번만 만든다. 키가 바뀌는 일은 없다(빌드 때 정해지는 공개 값).
  useEffect(() => {
    let cancelled = false;
    loadKakaoMaps(appKey).then(
      (api) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        const { lat, lng } = firstCenter.current;
        const map = new api.Map(container, {
          center: new api.LatLng(lat, lng),
          level: KAKAO_DEFAULT_LEVEL,
        });
        setReady({ api, map });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [appKey]);

  // 칸 크기가 바뀌면(화면 회전, 지나온 화면에서 돌아옴 — 감춰진 동안 크기가 0) 다시 그린다. 창 크기 변화는 SDK 가 본다.
  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !container) return;
    const observer = new ResizeObserver(() => ready.map.relayout());
    observer.observe(container);
    return () => observer.disconnect();
  }, [ready]);

  const pinsRef = useRef(pins);
  pinsRef.current = pins;

  // fitKey 가 바뀔 때만 맞춘다. 강조·선 모양이 바뀔 때는 지도를 움직이지 않는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fitKey 가 바뀔 때만 다시 맞춘다(핀은 ref 로 읽는다)
  useEffect(() => {
    if (!ready) return;
    const { api, map } = ready;
    const positions = pinsRef.current.map((pin) => pin.position);
    if (positions.length === 0) return;
    if (positions.length === 1) {
      map.setCenter(new api.LatLng(positions[0].lat, positions[0].lng));
      map.setLevel(KAKAO_SINGLE_PIN_LEVEL);
      return;
    }
    const bounds = new api.LatLngBounds();
    for (const { lat, lng } of positions) {
      bounds.extend(new api.LatLng(lat, lng));
    }
    map.setBounds(
      bounds,
      KAKAO_FIT_PADDING,
      KAKAO_FIT_PADDING,
      KAKAO_FIT_PADDING,
      KAKAO_FIT_PADDING,
    );
  }, [ready, fitKey]);

  useEffect(() => {
    if (!ready || !focus) return;
    const pin = pinsRef.current.find((p) => p.placeId === focus.placeId);
    if (pin) {
      ready.map.panTo(new ready.api.LatLng(pin.position.lat, pin.position.lng));
    }
  }, [ready, focus]);

  return (
    <div className="relative h-[50vh] max-h-[480px] min-h-[240px] w-full overflow-hidden rounded-2xl bg-surface">
      <div ref={containerRef} className="size-full" />
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-sub">
          지도를 불러오지 못했어요.
        </p>
      )}
      {ready &&
        lines.map((line) => (
          <KakaoLine key={line.key} ready={ready} line={line} />
        ))}
      {ready &&
        pins.map((pin) => (
          <KakaoPin
            key={pin.key}
            ready={ready}
            pin={pin}
            highlighted={pin.placeId === highlightedId}
            onClick={onPinClick}
          />
        ))}
    </div>
  );
}

function toLatLng(api: KakaoMapsApi, p: LatLngLiteral): KakaoLatLng {
  return new api.LatLng(p.lat, p.lng);
}

// 핀 하나 = 사용자 오버레이 하나. 핀 그림은 React 가 오버레이의 요소 안에 그린다(Google 칸과 같은 PinBody).
function KakaoPin({
  ready,
  pin,
  highlighted,
  onClick,
}: {
  ready: Ready;
  pin: MapPin;
  highlighted: boolean;
  onClick: (placeId: string) => void;
}) {
  const [element] = useState(() => document.createElement("div"));
  const overlayRef = useRef<KakaoCustomOverlay | null>(null);
  const zIndex = pinZIndex(pin, highlighted);
  const { lat, lng } = pin.position;

  // biome-ignore lint/correctness/useExhaustiveDependencies: 오버레이는 지도마다 한 번 만들고 위치·순서는 아래에서 고친다
  useEffect(() => {
    const overlay = new ready.api.CustomOverlay({
      position: toLatLng(ready.api, pin.position),
      content: element,
      // 핀을 누를 때 지도가 끌리거나 확대되지 않게 한다.
      clickable: true,
      xAnchor: 0.5,
      yAnchor: 0.5,
      zIndex,
    });
    overlay.setMap(ready.map);
    overlayRef.current = overlay;
    return () => {
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [ready, element]);

  useEffect(() => {
    overlayRef.current?.setPosition(new ready.api.LatLng(lat, lng));
  }, [ready, lat, lng]);

  useEffect(() => {
    overlayRef.current?.setZIndex(zIndex);
  }, [zIndex]);

  return createPortal(
    <button
      type="button"
      title={pin.title}
      aria-label={pin.title}
      onClick={() => onClick(pin.placeId)}
      className="block rounded-full"
    >
      <PinBody pin={pin} highlighted={highlighted} />
    </button>,
    element,
  );
}

// 선 하나 = 폴리라인 하나. 모양·색·좌표가 바뀌면 새로 그린다.
function KakaoLine({ ready, line }: { ready: Ready; line: MapLine }) {
  // 경로 선(#287 ③ 카카오 대중교통)은 인코딩 폴리라인을 풀어 그린다. 풀 수 없으면 양 끝 직선.
  // 좌표는 값으로 비교한다(그릴 때마다 새 배열이 와도 같은 선이면 다시 그리지 않는다).
  const pathKey = line.encodedPath
    ? `enc:${line.encodedPath}`
    : line.path.map((p) => `${p.lat},${p.lng}`).join(";");
  const color =
    line.style === "faint"
      ? FAINT_COLOR
      : lineHex(line.dayNumber ?? 1, "light");
  const pathRef = useRef(line);
  pathRef.current = line;

  // biome-ignore lint/correctness/useExhaustiveDependencies: 좌표는 pathKey 로 비교하고 ref 로 읽는다
  useEffect(() => {
    const polyline = new ready.api.Polyline({
      path: linePath(pathRef.current).map((p) => toLatLng(ready.api, p)),
      ...LINE_STYLES[line.style],
      strokeColor: color,
    });
    polyline.setMap(ready.map);
    return () => polyline.setMap(null);
  }, [ready, pathKey, line.style, color]);

  return null;
}

function linePath(line: MapLine): LatLngLiteral[] {
  if (line.style !== "route" || !line.encodedPath) return line.path;
  const decoded = decodePolyline(line.encodedPath);
  return decoded.length >= 2 ? decoded : line.path;
}

// 경로 선(③ 의 카카오 대중교통)은 실선, 직선 구간은 점선, 기준점 → 장소는 옅은 선. Google 칸과 같은 굵기·짙기.
const LINE_STYLES = {
  route: { strokeWeight: 5, strokeOpacity: 0.85, strokeStyle: "solid" },
  straight: { strokeWeight: 3, strokeOpacity: 0.9, strokeStyle: "shortdash" },
  faint: { strokeWeight: 2, strokeOpacity: 0.35, strokeStyle: "solid" },
} as const;
