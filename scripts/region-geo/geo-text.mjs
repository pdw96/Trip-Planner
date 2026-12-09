// 경계 표(src/lib/region-geo/<CC>.ts)의 글자 형식(#126). build.mjs 가 쓰고, 읽는 쪽은 src/lib/region-geo/index.ts 의 parseGeo.
//
// 한 줄 = 종류(u = 큰 단위, p = 작은 단위), 지역 ID, 고리들을 탭으로 나눈 것. 고리끼리는 ";", 수끼리는 " ".
// 고리 = 천분의 1도 정수 [경도, 위도, …]. 첫 점은 그대로, 둘째 점부터는 앞 점과의 차. 닫는 점(첫 점 반복)은 뺀다.
// 템플릿 문자열 안에 들어가므로 ID 에 나눔 글자·백틱·$·역슬래시가 있으면 거절한다(지역 표 생성기와 같은 규칙).

const BAD_ID = /[\t\n; `$\\]/;

// rings = GeoJSON 고리들([[경도, 위도], …], 닫힌 고리). 점이 셋 아래로 줄어든 고리는 뺀다. 남은 고리가 없으면 null.
export function encodeLine(kind, id, rings) {
  if (kind !== "u" && kind !== "p") throw new Error(`종류가 틀림: ${kind}`);
  if (!id || BAD_ID.test(id)) {
    throw new Error(`경계 표에 쓸 수 없는 ID: ${JSON.stringify(id)}`);
  }
  const out = [];
  for (const ring of rings) {
    const pts = [];
    for (const [lng, lat] of ring) {
      const x = Math.round(lng * 1000);
      const y = Math.round(lat * 1000);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error(`좌표가 수가 아님: ${id}`);
      }
      const last = pts.at(-1);
      if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
    }
    const [first] = pts;
    const end = pts.at(-1);
    if (pts.length > 1 && first[0] === end[0] && first[1] === end[1]) {
      pts.pop();
    }
    if (pts.length < 3) continue;
    const nums = [];
    let px = 0;
    let py = 0;
    for (const [x, y] of pts) {
      nums.push(x - px, y - py);
      px = x;
      py = y;
    }
    out.push(nums.map((n) => (n === 0 ? "0" : String(n))).join(" "));
  }
  return out.length > 0 ? `${kind}\t${id}\t${out.join(";")}` : null;
}

function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(a / 2);
}

const meanLng = (ring) => ring.reduce((s, p) => s + p[0], 0) / ring.length;

const lngSpan = (rings) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rings) {
    for (const [x] of r) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  return hi - lo;
};

// 날짜변경선(180도) 양쪽에 흩어진 나라(러시아 추코트카, 피지, 미국 알류샨, 뉴질랜드 채텀, 키리바시, 미국령 군소 제도 등)는
// 지도에서 이어지도록 한쪽 반구의 고리를 ±360 옮긴다(경도가 180 을 넘거나 -180 아래가 될 수 있다).
// 서반구(평균 경도 < 0) 고리를 +360 옮긴 것과 동반구 고리를 -360 옮긴 것은 서로 360 평행이동이라 경도 폭이 같다.
// 그 폭이 지금보다 좁고 180도 안이면 넓이가 작은 쪽을 옮긴다. 아니면 그대로 둔다.
// 고리 하나가 이미 경도 180도 넘게 펼쳐져 있으면(남극처럼 지구를 한 바퀴 두른 고리) 옮겨도 이어지지 않으므로 그대로 둔다.
// rings = 한 나라의 모든 고리(큰 단위·작은 단위 함께). 같은 순서로 돌려준다.
export function joinAntimeridian(rings) {
  if (rings.some((r) => lngSpan([r]) > 180)) return rings;
  let eastArea = 0;
  let westArea = 0;
  for (const r of rings) {
    if (meanLng(r) >= 0) eastArea += ringArea(r);
    else westArea += ringArea(r);
  }
  const moveWest = eastArea >= westArea; // 서반구(음수) 고리를 +360
  const moved = rings.map((r) => {
    const m = meanLng(r);
    if (moveWest && m < 0) return r.map(([x, y]) => [x + 360, y]);
    if (!moveWest && m >= 0) return r.map(([x, y]) => [x - 360, y]);
    return r;
  });
  const after = lngSpan(moved);
  return after < lngSpan(rings) && after <= 180 ? moved : rings;
}
