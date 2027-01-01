// 카카오 지도 Web SDK(국내 여행의 앱 안 지도, #287 ②). SDK 주소와 지도를 띄울지의 판단.
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

// autoload=false: 스크립트를 넣은 뒤 kakao.maps.load(콜백)으로 나머지를 불러온다(동적으로 넣을 때의 공식 방법).
export function kakaoSdkUrl(appKey: string): string {
  return `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false`;
}

export function appendKakaoSdkScript(
  doc: Document,
  appKey: string,
  onLoad: () => void,
  onError: () => void,
): void {
  const script = doc.createElement("script");
  // CSP가 숨기는 nonce 속성 대신 DOM의 nonce 프로퍼티를 읽는다.
  const nonce = doc.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
  if (nonce) script.nonce = nonce;
  script.src = kakaoSdkUrl(appKey);
  script.async = true;
  script.onload = onLoad;
  script.onerror = () => {
    script.remove();
    onError();
  };
  doc.head.appendChild(script);
}

// 카카오 기능이 켜졌고(kakaoMapsEnabled) JavaScript 키가 있을 때만 지도를 띄운다. 꺼졌으면 브라우저가 카카오를 부르지 않는다
// (처리방침 판 시행 전, 설계 '처리방침'). JavaScript 키는 웹 도메인 제한이 걸린 공개 값이다(Google 브라우저 키와 같은 자리).
export function kakaoMapConfig(o: {
  enabled: boolean;
  jsKey: string | undefined;
}): { jsKey: string } | null {
  const jsKey = o.jsKey?.trim() ?? "";
  return o.enabled && jsKey !== "" ? { jsKey } : null;
}

// 지도 확대 수준(카카오는 숫자가 작을수록 가깝다, 1~14). Google 지도의 zoom 12·15 와 비슷한 넓이.
export const KAKAO_DEFAULT_LEVEL = 8;
export const KAKAO_SINGLE_PIN_LEVEL = 4;
// 핀 맞추기 둘레 여백(px). Google 지도 칸과 같다.
export const KAKAO_FIT_PADDING = 48;
