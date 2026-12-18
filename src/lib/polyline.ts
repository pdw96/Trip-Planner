// 인코딩 폴리라인(정밀도 1e5). 카카오 대중교통 경로 좌표를 하루 동선 응답에 짧게 싣고(#287 ③),
// 카카오 지도 칸이 다시 풀어 그린다. 알고리즘은 Google 의 "Encoded Polyline Algorithm Format" 과 같다(형식일 뿐 Google 자료가 아니다).
// node --test 로 시험하므로 다른 모듈을 import 하지 않는다.

export type PolylinePoint = { lat: number; lng: number };

function encodeValue(delta: number): string {
  let v = delta < 0 ? ~(delta << 1) : delta << 1;
  let out = "";
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
}

export function encodePolyline(points: readonly PolylinePoint[]): string {
  let prevLat = 0;
  let prevLng = 0;
  let out = "";
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    out += encodeValue(lat - prevLat) + encodeValue(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

// 모양이 틀린(끝이 잘린) 글자는 온전히 읽힌 점까지만 돌려준다.
export function decodePolyline(encoded: string): PolylinePoint[] {
  const points: PolylinePoint[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let shift = 0;
    let result = 0;
    while (i < encoded.length) {
      const b = encoded.charCodeAt(i++) - 63;
      if (b < 0 || b > 63) return null;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) return result & 1 ? ~(result >> 1) : result >> 1;
      if (shift > 30) return null;
    }
    return null;
  };
  while (i < encoded.length) {
    const dLat = next();
    const dLng = dLat === null ? null : next();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}
