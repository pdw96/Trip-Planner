import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mobilePlatform,
  naverRouteUrl,
  parseNaverLocal,
  plainText,
} from "./naver-directions.ts";

test("plainText: 강조 태그와 엔터티를 푼다", () => {
  assert.equal(plainText("<b>청춘</b>회집 &amp; 바"), "청춘회집 & 바");
  assert.equal(
    plainText("A&lt;B&gt; &quot;C&quot; &#39;D&apos;"),
    "A<B> \"C\" 'D'",
  );
  assert.equal(
    plainText("Tom&#x27;s&nbsp;카페 &#0; &#xZZ;"),
    "Tom's 카페 &#0; &#xZZ;",
  );
  assert.equal(plainText("&amp;lt;b&amp;gt;"), "&lt;b&gt;");
});

test("parseNaverLocal: 10^7 정수 좌표와 소수 좌표를 모두 받는다", () => {
  const places = parseNaverLocal({
    items: [
      {
        title: "<b>청춘회집</b>",
        roadAddress: "부산광역시 남구 용소로 1",
        address: "부산광역시 남구 대연동 1",
        mapx: "1290947494",
        mapy: "351346862",
      },
      {
        title: "둘째",
        roadAddress: "",
        address: "서울특별시 마포구 1",
        mapx: 126.9,
        mapy: 37.5,
      },
    ],
  });
  assert.deepEqual(places, [
    {
      name: "청춘회집",
      address: "부산광역시 남구 용소로 1",
      lat: 35.1346862,
      lng: 129.0947494,
    },
    { name: "둘째", address: "서울특별시 마포구 1", lat: 37.5, lng: 126.9 },
  ]);
});

test("parseNaverLocal: 한국 밖·빈 이름·형식 틀림은 뺀다, 최대 5곳", () => {
  const item = (mapx, mapy, title = "가게") => ({ title, mapx, mapy });
  assert.deepEqual(
    parseNaverLocal({
      items: [
        item("1390000000", "351000000"), // 경도 139 = 일본
        item("1290000000", "351000000", "<b></b>"),
        item("abc", "35"),
        null,
        "x",
      ],
    }),
    [],
  );
  assert.deepEqual(parseNaverLocal(null), []);
  assert.deepEqual(parseNaverLocal({ items: "x" }), []);
  const many = Array.from({ length: 7 }, (_, i) =>
    item("1290000000", "351000000", `가게${i}`),
  );
  assert.equal(parseNaverLocal({ items: many }).length, 5);
});

test("mobilePlatform", () => {
  assert.equal(
    mobilePlatform("Mozilla/5.0 (Linux; Android 14; SM-S918N) Chrome/131"),
    "android",
  );
  assert.equal(
    mobilePlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"),
    "ios",
  );
  assert.equal(
    mobilePlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"),
    null,
  );
});

test("naverRouteUrl: 출발지 없이 도착지만, 안드로이드는 intent", () => {
  const dest = { lat: 35.1346862, lng: 129.0947494, name: "청춘회집 & 바" };
  const app = "https://trip-planner-beta-pink.vercel.app";
  const ios = naverRouteUrl("ios", dest, app);
  assert.ok(ios.startsWith("nmap://route/public?"));
  const q = new URLSearchParams(ios.slice(ios.indexOf("?") + 1));
  assert.equal(q.get("dlat"), "35.1346862");
  assert.equal(q.get("dlng"), "129.0947494");
  assert.equal(q.get("dname"), "청춘회집 & 바");
  assert.equal(q.get("appname"), app);
  assert.equal(q.get("slat"), null);
  assert.ok(!ios.includes("+") && ios.includes("%20%26%20"));

  const android = naverRouteUrl("android", dest, app);
  assert.ok(android.startsWith("intent://route/public?"));
  assert.ok(
    android.endsWith(
      "#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;end",
    ),
  );
  assert.equal(
    android.slice("intent://".length, android.indexOf("#")),
    ios.slice("nmap://".length),
  );
});

test("naverRouteUrl: 출발지를 주면 slat/slng/sname 을 도착지 앞에 넣는다", () => {
  const dest = { lat: 35.1346862, lng: 129.0947494, name: "청춘회집" };
  const origin = { lat: 35.1631, lng: 129.1639, name: "해운대 숙소" };
  const app = "https://trip-planner-beta-pink.vercel.app";
  const ios = naverRouteUrl("ios", dest, app, origin);
  const q = new URLSearchParams(ios.slice(ios.indexOf("?") + 1));
  assert.equal(q.get("slat"), "35.1631");
  assert.equal(q.get("slng"), "129.1639");
  assert.equal(q.get("sname"), "해운대 숙소");
  assert.equal(q.get("dlat"), "35.1346862");
  assert.equal(q.get("appname"), app);
  assert.ok(ios.indexOf("slat=") < ios.indexOf("dlat="));
  assert.ok(!ios.includes("+"));

  const android = naverRouteUrl("android", dest, app, origin);
  assert.equal(
    android.slice("intent://".length, android.indexOf("#")),
    ios.slice("nmap://".length),
  );
  // null 이면 지금처럼 현재 위치에서 출발.
  assert.equal(
    naverRouteUrl("ios", dest, app, null),
    naverRouteUrl("ios", dest, app),
  );
});
