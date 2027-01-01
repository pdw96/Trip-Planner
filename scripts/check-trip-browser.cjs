// check-security.sh가 띄운 임시 DB와 로컬 운영 빌드만 쓴다. Google 로그인은
// Better Auth의 테스트 세션으로 대체하고 브라우저의 외부 요청은 차단한다.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { existsSync } = require("node:fs");
const { chromium } = require("playwright-core");
const { betterAuth } = require("better-auth");
const { testUtils } = require("better-auth/plugins");
const base = "http://127.0.0.1:35431";
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55439");
assert.equal(url.username, "fixture");
assert.equal(url.search, "");
assert.equal(process.env.DB_CONNECTION, "url");
assert.equal(process.env.BETTER_AUTH_URL, base);
const { auth } = require("../src/lib/auth.ts");
const { db } = require("../src/db/index.ts");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) =>
  page.getByRole("heading", { name, exact: true }).waitFor();
const openPeople = (page) =>
  page
    .locator('section[aria-labelledby="members-heading"] summary:visible')
    .click();
// 실제 응답에 적용된 정책의 동작을 확인한다. 외부 주소는 모두 가짜 응답으로 끝낸다.
async function checkPagePolicy(browser) {
  const page = await browser.newPage();
  try {
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": base },
        contentType: "text/plain",
        body: "fixture",
      });
    });
    // strict-dynamic은 신뢰한 스크립트가 추가한 요소와 HTML 파서가 읽는 요소를 구분한다.
    await page.addInitScript(() => {
      // 브라우저가 같은 연결을 여러 번 보고할 수 있어 위반 대상과 지시문으로 구분한다.
      window.fixtureEvents = new Set();
      document.addEventListener("securitypolicyviolation", (event) => {
        window.fixtureEvents.add(
          `${event.disposition}/${event.effectiveDirective}/${event.blockedURI.split("/").slice(0, 3).join("/")}`,
        );
      });
    });
    await page.route(`${base}/privacy`, async (route) => {
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      await route.fulfill({
        response,
        body: "<!doctype html><script>window.fixtureRan = true</script>",
      });
    });
    await page.goto(`${base}/privacy`);
    const result = await page.evaluate(async () => {
      const allowed = await Promise.all(
        ["maps.googleapis.com", "dapi.kakao.com"].map(async (host) =>
          (await fetch(`https://${host}/fixture`)).text(),
        ),
      );
      const other = await fetch("https://fixture.invalid/check").then(
        () => true,
        () => false,
      );
      return {
        allowed,
        other,
        ran: !!window.fixtureRan,
      };
    });
    const enforce = process.env.TRIP_CSP_MODE === "enforce";
    assert.deepEqual(result.allowed, ["fixture", "fixture"]);
    assert.equal(result.ran, !enforce);
    assert.equal(result.other, !enforce);
    await page.waitForFunction(() => window.fixtureEvents.size >= 2);
    const mode = enforce ? "enforce" : "report";
    assert.deepEqual(
      await page.evaluate(() => Array.from(window.fixtureEvents).sort()),
      [
        `${mode}/connect-src/https://fixture.invalid`,
        `${mode}/script-src-elem/inline`,
      ],
    );
    console.log("CSP 지도 연결과 미허용 연결·스크립트 검사 통과", mode);
  } finally {
    await page.close();
  }
}

// 초기 응답만 별도 문서로 파싱한다. 실행 중인 화면과 RSC 스크립트의 문자열은 검사 대상에서 제외한다.
function initialTripContent(page, markup) {
  return page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "text/html");
    return {
      title: doc.querySelector("h1")?.textContent.trim() ?? null,
      back: [...doc.querySelectorAll('a[href="/"]')].some(
        (link) => link.textContent.trim() === "← 뒤로",
      ),
      nonces: [...doc.scripts].map((script) => script.nonce),
    };
  }, markup);
}

async function run(width = 390, height = 844) {
  const helper = betterAuth({ ...auth.options, plugins: [testUtils()] });
  const { test } = await helper.$context;
  const browser = await chromium.launch({
    executablePath: [
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
    ].find(existsSync),
  });
  const errors = [];
  try {
    if (width === 390) await checkPagePolicy(browser);
    const person = async (name, mobile = false) => {
      const context = await browser.newContext({
        viewport: mobile ? { width, height } : { width: 1280, height: 844 },
        isMobile: mobile,
        hasTouch: mobile,
        deviceScaleFactor: mobile ? 2 : 1,
        baseURL: base,
        locale: "ko-KR",
        timezoneId: "Asia/Seoul",
      });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === base
          ? route.continue()
          : route.abort(),
      );
      const user = await test.saveUser(
        test.createUser({ name, email: `${randomUUID()}@example.invalid` }),
      );
      const { cookies } = await test.login({ userId: user.id });
      await context.addCookies(cookies);
      await context.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          console.error("CSP violation", event.effectiveDirective);
        });
      });
      const page = await context.newPage();
      page.on("console", (message) => {
        if (message.text().startsWith("CSP violation"))
          errors.push(message.text());
      });
      page.setDefaultTimeout(12000);
      page.on("pageerror", (e) => errors.push(e.name));
      return page;
    };
    const owner = await person("여행 주인");
    const member = await person("여행 동행", true);
    await owner.goto("/trips/new");

    await button(owner, "만들기").click();
    await owner
      .getByText("여행 이름을 입력해 주세요.", { exact: true })
      .waitFor();
    console.log("빈 양식 검증 통과");
    await owner
      .getByRole("textbox", { name: "여행 이름", exact: true })
      .fill("서울 산책");
    await owner.getByText("날짜를 선택해 주세요").click();
    // 월말에도 홈의 다음 여행에 표시되는 날짜를 고른다.
    await button(owner, "다음 달").click();
    const days = owner.locator("dialog[open] button[data-date]");
    const date = await days.nth(8).getAttribute("data-date");
    await days.nth(8).click();
    await days.nth(10).click();
    await button(owner, "적용하기").click();
    const kind = owner.getByRole("radio", { name: "해외" });
    if (await kind.isVisible()) await kind.check();
    await button(owner, "만들기").click();
    await heading(owner, "서울 산책");
    const trip = owner.url();
    assert.match(new URL(trip).pathname, /^\/trips\/[0-9a-f-]{36}$/);
    await owner.getByRole("link", { name: "고치기", exact: true }).click();
    await heading(owner, "여행 고치기");
    await owner
      .getByRole("textbox", { name: "여행 이름", exact: true })
      .fill("서울 여행");
    await owner
      .getByRole("textbox", { name: "메모 (선택)", exact: true })
      .fill("함께 걷기");
    await button(owner, "여행 날짜").click();
    await owner
      .getByRole("dialog", { name: "여행 날짜 선택" })
      .getByRole("button", { name: "닫기" })
      .click();
    await button(owner, "저장").click();
    await heading(owner, "서울 여행");
    await owner.reload();
    await owner.getByText("함께 걷기", { exact: true }).waitFor();
    await heading(owner, "서울 여행");
    console.log("날짜 선택·생성·수정·새로고침 통과");
    await button(owner, "+ 일정 추가").first().click();
    await owner
      .getByRole("textbox", { name: "제목 (장소가 있으면 선택)", exact: true })
      .fill("첫 산책");
    await button(owner, "저장").click();
    await owner.getByText("첫 산책", { exact: true }).first().waitFor();
    await owner.reload();
    await owner.getByText("첫 산책", { exact: true }).first().waitFor();
    await owner
      .getByRole("heading", { name: "가 볼 곳", exact: true })
      .waitFor();
    // 직접 방문한 홈과 상세에서 인증한 본문이 원래 응답만으로 표시돼야 한다.
    const view = await owner.context().newPage();
    const extra = [];
    view.on("request", (req) => {
      if (new URL(req.url()).pathname.endsWith("/snapshot"))
        extra.push(req.method());
    });
    try {
      await view.goto("/");
      await heading(view, "다음 여행");
      await view.getByRole("link", { name: /서울 여행/ }).waitFor();
      await view.goto(trip);
      await heading(view, "서울 여행");
      await view.getByText("첫 산책", { exact: true }).first().waitFor();
      // 키와 외부 연결이 없는 빌드에서 각 기능의 첫 조작이 실제 코드를 가져오는지 확인한다.
      const chunks = () =>
        view.evaluate(() =>
          performance
            .getEntriesByType("resource")
            .filter(
              (e) =>
                e.initiatorType === "script" &&
                e.name.includes("/_next/static/"),
            )
            .map((e) => e.name),
        );
      const firstUse = async (name, action) => {
        const initial = new Set(await chunks());
        await action();
        const loaded = (await chunks()).filter((url) => !initial.has(url));
        assert.ok(loaded.length > 0, `${name} 첫 사용 시 모듈 로드`);
        return loaded;
      };
      const add = button(view, "+ 일정 추가").first();
      await add.waitFor();
      const title = view.getByRole("textbox", {
        name: "제목 (장소가 있으면 선택)",
        exact: true,
      });
      const openEditor = async () => {
        await add.press("Enter");
        await title.waitFor();
      };
      const editor = await firstUse("일정", openEditor);
      const close = async () => {
        await title
          .locator("xpath=ancestor::form")
          .getByRole("button", { name: "닫기", exact: true })
          .click();
        await add.waitFor();
      };
      await close();
      await openEditor();
      const again = await chunks();
      for (const url of editor)
        assert.equal(again.filter((name) => name === url).length, 1);
      await close();
      await firstUse("날짜별 지도", async () => {
        await view
          .getByRole("button", { name: /^1일차 / })
          .first()
          .click();
        await view.getByText("이 날 일정에 고른 장소가 없어요").waitFor();
      });
      await button(view, "전체").first().click();
      await heading(view, "가 볼 곳");
      await firstUse("예산", async () => {
        await view
          .getByRole("button", { name: /예산 정하기/ })
          .first()
          .click();
        await view.locator('dialog[open] input[name="totalAmount"]').waitFor();
      });
      await view.keyboard.press("Escape");
      await view.locator("dialog[open]").waitFor({ state: "hidden" });
      console.log("편집기·지도·예산 첫 사용 로드 및 편집기 재사용 통과");
      assert.deepEqual(extra, []);
      const denied = await member.request.get(trip);
      assert.equal((await denied.text()).includes("첫 산책"), false);
      await denied.dispose();
      console.log("홈·상세 직접 방문 및 비참여자 본문 격리 통과");
    } finally {
      await view.close();
    }
    const saveUrl = `${base}/api/trips/${new URL(trip).pathname.split("/").at(-1)}/save`;
    const snapshotUrl = saveUrl.replace(/save$/, "snapshot");
    const snapshot = async (page, status) => {
      const res = await page.request.get(snapshotUrl);
      assert.equal(res.status(), status);
      assert.match(res.headers()["cache-control"], /no-store/);
      const body = await res.json();
      await res.dispose();
      if (status !== 200) assert.equal(body, null);
      return body;
    };
    await snapshot(member, 404);
    const guest = await fetch(snapshotUrl);
    assert.equal(guest.status, 401);
    await guest.text();
    const dayRoute = `${trip}/day-route?date=${date}`;
    const checkRoute = async (page, status) => {
      const res = await page.request.get(dayRoute);
      assert.equal(res.status(), status);
      assert.match(res.headers()["cache-control"], /no-store/);
      assert.equal((await res.json()).ok, status === 200);
      await res.dispose();
    };
    await checkRoute(owner, 200);
    await checkRoute(member, 404);
    console.log("일정 저장·재조회·참여 전 동선 접근 거절 통과");
    // 같은 여행의 공동 예산과 개인 지출이 새로고침·나가기·재참여 뒤에도 구분되는지 본다.
    const budgetButton = (page) =>
      page.getByRole("button", { name: /예산 열기/ }).first();
    const closeBudget = async (page) => {
      const close = button(page, "예산 닫기");
      if (await close.isVisible()) await close.click();
    };
    const addExpense = async (page, title) => {
      await button(page, "+ 지출").click();
      const form = page.getByRole("dialog", { name: "일정 밖 지출 넣기" });
      await form.locator('input[name="title"]').fill(title);
      await form.locator('input[name="estimateAmount"]').fill("12500");
      await button(form, "저장").click();
      await form.waitFor({ state: "hidden" });
    };
    await owner
      .getByRole("button", { name: /예산 정하기/ })
      .first()
      .click();
    const sheet = owner
      .locator("dialog[open]")
      .filter({ has: owner.locator('input[name="totalAmount"]') });
    await sheet.getByLabel("총 예산", { exact: true }).fill("100000");
    const refreshRequest = (r) =>
      r.method() === "GET" &&
      new URL(r.url()).pathname === new URL(trip).pathname &&
      r.headers().rsc === "1" &&
      !r.headers()["next-router-prefetch"];
    let refreshes = 0;
    owner.on("request", (request) => {
      if (refreshRequest(request)) refreshes++;
    });
    // 동일 URL에 연속 POST하면 Chromium에서 직전 응답 본문이 사라질 수 있다.
    let item;
    const partial = async (click) => {
      let body;
      const capture = async (route) => {
        const request = route.request();
        if (request.method() !== "POST") return route.fallback();
        const res = await route.fetch({ maxRedirects: 0 });
        body = await res.text();
        await route.fulfill({ response: res });
      };
      await owner.route(saveUrl, capture);
      const [response] = await Promise.all([
        owner.waitForResponse(
          (r) => r.request().method() === "POST" && r.url() === saveUrl,
        ),
        click(),
      ]);
      assert.equal(response.status(), 200);
      await owner.unroute(saveUrl, capture);
      assert.match(response.headers()["cache-control"], /no-store/);
      const result = JSON.parse(body);
      item = Object.keys(result.patch.rows)[0];
      assert.ok(item);
      assert.match(body, /"patch":\{"scope":/);
      assert.ok(
        !body.includes("첫 산책") && !body.includes("동행 개인 교통비"),
      );
    };
    await partial(() => button(sheet, "저장").click());
    await sheet.waitFor({ state: "hidden" });
    await closeBudget(owner);
    const doneBox = owner.getByRole("checkbox", { name: "첫 산책 완료" });
    const actual = owner.getByLabel("실제 지출", { exact: true });
    await partial(() => doneBox.click());
    await actual.fill("4321");
    await partial(() => button(owner, "저장").click());
    await actual.waitFor({ state: "hidden" });
    assert.equal(await doneBox.isChecked(), true);
    await partial(() => doneBox.click());
    await owner
      .getByRole("checkbox", { name: "첫 산책 완료", checked: false })
      .waitFor();
    await partial(() => doneBox.click());
    await actual.waitFor();
    assert.equal((await actual.inputValue()).replaceAll(",", ""), "4321");
    await partial(() => doneBox.click());
    await actual.waitFor({ state: "hidden" });
    console.log(
      "예산 설정·완료·실제 지출 부분 갱신 및 완료 해제 후 금액 유지 통과",
    );
    assert.equal(refreshes, 0, "정상 저장은 별도 화면 요청 없이 끝나야 함");
    const change = { kind: "done", item, done: true };
    const post = async (page, data, status, origin = base) => {
      const res = await page.request.post(saveUrl, {
        headers: { origin },
        data,
      });
      assert.equal(res.status(), status);
      assert.match(res.headers()["cache-control"], /no-store/);
      const payload = await res.json();
      await res.dispose();
      return payload;
    };
    // 다른 탭의 저장을 흉내 낸다. 현재 탭은 복귀 때 저장 결과를 다시 읽어야 한다.
    const sync = async (done) => {
      assert.equal((await post(owner, { ...change, done }, 200)).ok, true);
      let count = 0;
      const countRead = (req) => {
        if (req.url() === snapshotUrl) count++;
      };
      owner.on("request", countRead);
      await Promise.all([
        owner.waitForResponse(
          (r) => r.url() === snapshotUrl && r.status() === 200,
        ),
        owner.evaluate(() => {
          for (let i = 0; i < 3; i++)
            document.dispatchEvent(new Event("visibilitychange"));
        }),
      ]);
      await owner
        .getByRole("checkbox", { name: "첫 산책 완료", checked: done })
        .waitFor();
      owner.off("request", countRead);
      assert.equal(count, 1);
      assert.equal(refreshes, 0);
    };
    await sync(true);
    await sync(false);
    console.log("탭 복귀 중복 요청 병합과 화면 갱신 통과");
    const anonymous = await fetch(saveUrl, {
      method: "POST",
      headers: { origin: base, "content-type": "application/json" },
      body: JSON.stringify(change),
    });
    assert.equal(anonymous.status, 401);
    await anonymous.text();
    // 익명 요청도 JSON 검증을 통과한 경우에만 401이다. UTF-8 중간에서 본문을 나눈다.
    const splitBody = async (size, invalid = false) => {
      const body = Buffer.alloc(size, 32);
      body.write('{"text":"여행"}');
      if (invalid) body[10] = 0xff;
      const response = await fetch(saveUrl, {
        method: "POST",
        headers: { origin: base, "content-type": "application/json" },
        duplex: "half",
        body: (async function* () {
          yield body.subarray(0, 10);
          await new Promise((resolve) => setTimeout(resolve, 10));
          yield body.subarray(10);
        })(),
      });
      await response.text();
      return response.status;
    };
    assert.equal(await splitBody(8192, true), 400);
    assert.equal(await splitBody(8192), 401);
    assert.equal(await splitBody(8193), 400);
    await post(owner, change, 403, "https://other.invalid");
    await post(owner, { ...change, done: "true" }, 400);
    await post(owner, { ...change, junk: "a".repeat(8300) }, 400);
    assert.deepEqual(await post(member, change, 200), { ok: false });
    console.log("저장 API 비로그인·다른 출처·잘못된 입력·미참여자 차단 통과");
    await addExpense(owner, "공동 입장료");
    await owner.reload();
    await budgetButton(owner).click();
    await owner.getByText("공동 입장료", { exact: true }).first().waitFor();
    await closeBudget(owner);
    console.log("공동 예산과 지출 저장·재조회 통과");
    await openPeople(owner);
    await button(owner, "초대 링크 만들기").click();
    const link = await owner
      .getByLabel("초대 링크", { exact: true })
      .inputValue();
    assert.equal(new URL(link).origin, base);
    assert.ok(new URL(link).hash);
    const join = async (again) => {
      await member.goto(link);
      if (again)
        await member.getByText(/전에 이 여행에서 떼어 낸 기록/).waitFor();
      await button(member, "참여").tap();
      await member.waitForURL(trip);
      await heading(member, "서울 여행");
      await member.getByText("첫 산책", { exact: true }).first().waitFor();
      await checkRoute(member, 200);
      assert.equal(
        await member.getByRole("checkbox", { name: "첫 산책 완료" }).count(),
        0,
      );
      if (!again) await addExpense(member, "동행 개인 교통비");
      await budgetButton(member).click();
      await member
        .getByText("동행 개인 교통비", { exact: true })
        .first()
        .waitFor();
      await closeBudget(member);
      await openPeople(member);
      await button(member, "나가기").waitFor();
      assert.equal(await button(member, "삭제").count(), 0);
      assert.equal(
        await member.getByRole("link", { name: "고치기", exact: true }).count(),
        0,
      );
      assert.ok(
        await member.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    };
    await owner.reload();
    await doneBox.waitFor();
    await join(false);
    {
      // 공백이 있는 종료 태그와 스크립트 안의 가짜 제목·링크를 구분한다.
      const fixture = await initialTripContent(
        owner,
        `<script nonce="fixture">const data = '<h1>서울 여행</h1><a href="/">← 뒤로</a>';</script ><h1>다른 여행</h1>`,
      );
      assert.deepEqual(fixture, {
        title: "다른 여행",
        back: false,
        nonces: ["fixture"],
      });
      const nonces = new Set();
      for (const page of [member, owner, member]) {
        const doc = await page.request.get(trip);
        const markup = await doc.text();
        const initial = await initialTripContent(page, markup);
        assert.equal(initial.title, "서울 여행");
        assert.ok(initial.back);
        assert.match(doc.headers()["cache-control"], /no-store/);
        const nonce = doc
          .headers()
          [
            process.env.TRIP_CSP_MODE === "enforce"
              ? "content-security-policy"
              : "content-security-policy-report-only"
          ].match(/'nonce-([^']+)'/)[1];
        assert.ok(!nonces.has(nonce));
        nonces.add(nonce);
        assert.ok(initial.nonces.length > 0);
        for (const value of initial.nonces) assert.equal(value, nonce);
        assert.equal(markup.includes("동행 개인 교통비"), page === member);
        await doc.dispose();
      }
    }
    const mine = await snapshot(member, 200);
    const shared = await snapshot(owner, 200);
    assert.notEqual(mine.scope, shared.scope);
    assert.ok(JSON.stringify(mine).includes("동행 개인 교통비"));
    assert.ok(!JSON.stringify(shared).includes("동행 개인 교통비"));
    assert.deepEqual(await post(member, change, 200), { ok: false });
    const sharedEdit = await post(
      member,
      { kind: "actual", item, side: "shared", amount: "777", currency: "KRW" },
      200,
    );
    assert.equal(sharedEdit.ok, false);
    await post(
      member,
      {
        kind: "settings",
        sharedDirty: "1",
        currency: "KRW",
        mode: "shared",
        totalAmount: "777",
      },
      404,
    );
    // 다른 회원이 참여한 뒤 처음 저장할 때는 멤버와 권한도 새로 읽는다.
    await Promise.all([
      owner.waitForResponse(
        (r) => refreshRequest(r.request()) && r.status() === 200,
      ),
      partial(() => doneBox.click()),
    ]);
    console.log(
      "참여 인원이 바뀌면 기존 화면에 부분 응답을 합치지 않고 갱신함",
    );
    console.log("휴대폰 너비 초대 참여·보기 권한 통과");
    member.once("dialog", (dialog) => dialog.accept());
    await button(member, "나가기").tap();
    await member.waitForURL(`${base}/`);
    await checkRoute(member, 404);
    assert.deepEqual(await post(member, change, 200), { ok: false });
    await snapshot(member, 404);
    await join(true);
    assert.ok(
      JSON.stringify(await snapshot(member, 200)).includes("동행 개인 교통비"),
    );
    console.log("여행 나가기·기록 안내·재참여 통과");
    await owner.reload();
    await budgetButton(owner).click();
    await owner.getByText("공동 입장료", { exact: true }).first().waitFor();
    assert.equal(
      await owner.getByText("동행 개인 교통비", { exact: true }).count(),
      0,
    );
    await closeBudget(owner);
    await openPeople(owner);
    console.log("재참여 뒤 개인 지출 유지와 주인에게 비공개 확인");
    owner.once("dialog", (dialog) => dialog.accept());
    await button(owner, "삭제").click();
    await owner.waitForURL(`${base}/`);
    await checkRoute(member, 404);
    assert.deepEqual(errors, []);
    console.log("여행 삭제 및 브라우저 오류 검사 통과");
  } finally {
    await browser.close();
  }
}
async function main() {
  await run();
  if (process.env.TRIP_MOBILE_MATRIX === "1") {
    for (const [width, height] of [
      [320, 568],
      [412, 915],
      [844, 390],
    ]) {
      console.log(`터치 화면 ${width}×${height}`);
      await run(width, height);
    }
  }
}
main().finally(() => db.$client.end());
