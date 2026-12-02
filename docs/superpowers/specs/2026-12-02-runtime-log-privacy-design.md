# 런타임 로그에 회원 정보가 섞이지 않게 (#149)

2026-12-02. #139 설계(`2026-12-01-operator-access-design.md`) §7.1 에서 나눈 이슈.

## 1. 왜

Claude 세션은 배포를 확인하려고 Vercel 런타임 로그·오류를 읽는다(Vercel 커넥터 읽기 전용 묶음, #139 §5.3). 운영자도 대시보드에서 같은 로그를 본다. 이 로그에 회원이 넣은 내용이나 참여 권한을 주는 비밀값이 섞이면:
- #139 가 정한 "세션은 원본을 보지 않는다"가 로그로 새고,
- 처리방침(#142)에 "오류·접속 기록에 회원 내용이 남을 수 있다"고 적어야 한다.

처리방침을 쓰기 전에 로그에 남는 것을 "회원 내용 없음"으로 만들고, 남는 것만 정확히 적을 수 있게 한다.

## 2. 지금 상태 (조사 결과)

- 앱이 직접 남기는 로그(`console.*`)는 이미 오류 이름·HTTP 상태·고정 문구만 남긴다(`google-maps-server.ts`, `day-route/route.ts`, `budget-data.ts` 등).
- **구멍 1 — 처리하지 못한 오류.** Next 는 Server Component·Server Action·Route Handler 에서 잡지 못한 오류를 `console.error(오류)` 로 넘긴다(`next/dist/server/app-render/create-error-handler.js`, `router-server.js` 의 `uncaughtException`). Node 는 오류를 찍을 때 메시지, stack, 오류에 붙은 칸, `cause` 를 모두 찍는다.
  - Drizzle 0.45.4 `DrizzleQueryError`: 메시지가 `Failed query: <SQL>\nparams: <값들>` 이고 `params` 칸도 붙는다(여행 제목, 메모, 이메일 등).
  - Neon `NeonDbError`(cause): `message`(예: `invalid input syntax for type uuid: "…"`), `detail`(예: `Key (…)=(…) already exists`), `where`, `internalQuery` 에 값이 들어갈 수 있다. `code`(SQLSTATE)·`constraint`·`table`·`column`·`schema`·`dataType` 에는 값이 없다.
  - Better Auth 는 `logger.error("Failed to create user", e)` 처럼 DB 오류를 통째로 넘긴다(가입 실패 시 이메일·이름). 기본 로거는 `console.error/warn/log` 로 내보낸다(`@better-auth/core/dist/env/logger.mjs`).
  - DB 가 아닌 오류도 값이 붙을 수 있다: `new URL(값)` 실패 시 `input: '<값>'` 칸.
- **구멍 2 — 초대 비밀값이 경로에.** 초대 링크는 `/invite/<비밀값>`(만료 없음, 주인이 끄거나 새로 만들 때까지 유효). Vercel 은 런타임 로그 한 줄마다 요청 경로를 붙이고(실제 로그에서 확인), CDN 요청 기록(`vercel logs requests`)은 모든 요청의 경로를 남긴다. 링크 미리보기 크롤러의 GET 도 남는다.
- **공식 기능 확인.**
  - Next 16.4.6: 프로덕션 서버 로그를 바꾸는 설정이 없다(`logging` 은 개발 모드 전용). `instrumentation.ts` 의 `onRequestError` 는 오류를 다른 곳에 더 보내는 고리일 뿐 기본 출력을 막지 못한다.
  - Vercel: 서버 로그 가리기 기능 없음(Web Analytics `beforeSend` 뿐).
  - Drizzle: v1 `1.0.0-rc.5`(2026-10-21)부터 params 를 기본으로 뺀다(`paramsInErrors`, drizzle-orm#5939). 안정판(`latest`)은 아직 0.45.4.
  - Better Auth: `logger.log` 로 출력을 바꿀 수 있다.

### 2.1 실행해서 확인한 것 (2026-12-02, 커밋하지 않은 실험)

코드·문서를 읽은 것만으로는 틀릴 수 있어(버전 차이, 다른 실행 경로) 핵심 전제를 돌려 봤다.
- 설치본 = lockfile: `next` 16.4.6, `drizzle-orm` 0.45.4, `@neondatabase/serverless` 1.2.1, `better-auth`·`@better-auth/core` 1.7.27. Vercel 은 lockfile 로 설치하므로 같은 버전이 돈다.
- **Next 프로덕션 서버**(`next build` + `next start`, 임시 경로): Route Handler 오류, Suspense 안 Server Component 오류, 처리하지 못한 Promise 거부(`unhandledRejection`)가 모두 `console.error("⨯", 오류 객체)` 꼴로 넘어왔다. 출력에 메시지, `params` 칸, `cause` 메시지, digest 가 그대로 나왔다. 임시 `instrumentation.ts` 의 `console.error` 감싸기가 세 경우 모두 오류 객체를 받았다. → 거르개 방식이 동작한다.
- **실제 `dev` DB 에서 틀린 쿼리**(`select $1::uuid`, 값 `SECRET-TEXT`): 바깥 오류 `name` 은 `Error`(DrizzleQueryError 아님), 메시지에 값이 있음, `cause` 는 `NeonDbError`(`code` `22P02`)이고 **그 메시지에도 값이 있음**.
- Node 22 `util.inspect`: 오류에 붙은 칸, `cause` 메시지, `new URL` 의 `input` 이 모두 출력된다.
- 코드 위치(stack)는 빌드된 파일 기준(`.next/server/chunks/…:1:6480`)이다. 원본 줄은 나오지 않으므로 위치는 "어느 묶음 파일"까지만 알려 준다.
- **Node 26**(Vercel 의 `runtime=nodejs26.x`): 사용자 허용으로 `node@26`(v26.14.0)을 내려받아 같은 실험을 했다. `util.inspect` 결과가 22 와 같고, Node 26 으로 띄운 `next start` 에서도 세 경우 모두 `console.error` 감싸기가 오류 객체를 받았으며 출력 모양도 같았다.
- **빌드 단계**: 빌드 중 미리 그리기(prerender)에서 난 오류는 Next 가 `params` 째 빌드 로그에 찍는다. 확인됨: `register()` 는 빌드 단계에서 돌지 않아 빌드 로그에는 남는다(정적 경로가 던지게 해 `npm run build` 출력에서 `params` 값과 메시지가 그대로 보임). 운영 서버 시작 뒤의 런타임 출력은 거른다.

## 3. 목표 · 하지 않을 것 · 실패 기준

목표
1. 서버가 `console` 로 내보내는 오류에서 회원 내용(쿼리 값, DB 원문 메시지, 오류에 붙은 입력값)을 지운다. 어느 코드가 어디서 왜(오류 종류·코드·제약) 실패했는지는 남긴다.
2. 초대 비밀값이 요청 경로·쿼리에 실리지 않게 한다.
3. 처리방침(#142)에 적을 "로그에 남는 것"을 확정한다.

하지 않을 것
- `/trips/<uuid>` 경로는 그대로 둔다. 무작위 번호이고 함께하는 사람으로 로그인해야 열리며 회원이 쓴 내용이 아니다. 세션에는 번호를 내용과 이을 방법이 없다(프로덕션 DB 접근 없음, #139). 다만 DB 를 가진 운영자에게는 회원과 잇는 정보의 입수 가능성이 높아 개인정보(법 제2조제1호 나목)일 수 있다. 그래서 "남지 않는다"가 아니라 처리방침에 접속 기록(경로·시각·지역)으로 적는다. 근거는 §9.
- OAuth 콜백의 `code`·`state` 쿼리: `code` 는 곧 만료되고 한 번만 쓰인다(RFC 6749 §4.1.2), Better Auth 의 `state` 는 10분 뒤 만료된다(`api/state/oauth.mjs` 의 `expiresAt: Date.now() + 6e5`). 회원 내용이 아니다. 그대로 둔다.
- Drizzle v1 으로 올리기: RC 이고 바뀌는 점이 많다. 안정판이 나오면 Dependabot 큰 버전 PR 로 받는다(그때 `paramsInErrors` 를 켜지 않는다).
- Vercel 커넥터의 로그 도구 막기(고르지 않은 C안).
- 외부 오류 수집 서비스(Sentry 등) 도입: 새 위탁·국외 이전이 생긴다.

실패 기준(동작해도 실패로 본다)
- 회원 내용이 한 가지 길이라도 로그에 남는다(DB·비DB 오류, Better Auth, 처리하지 못한 거부).
- 지운 결과 배포 확인 때 "무엇이 깨졌는지"조차 알 수 없다(종류·위치·digest 가 사라짐).
- 이미 보낸 옛 초대 링크가 열리지 않는다.
- 초대 흐름(비로그인 → Google 로그인 → 돌아와 참여)이 깨진다.

## 4. 방법 (고른 것과 이유)

### 4.1 오류 지우기

| 안 | 내용 | 판정 |
|---|---|---|
| A | DB 오류만 골라 값을 빼고 나머지는 그대로 | 고르지 않음: DB 가 아닌 오류에 붙은 값(`new URL` 의 `input` 등)을 못 막는다(사용자가 이 약점을 짚음) |
| **A′** | **모든 오류를 "정한 칸만 남긴" 사본으로 바꾼다. 메시지는 기본으로 지우고, 우리 코드가 정한 문구의 오류만 남긴다** | **고름** |
| B | 모든 오류의 메시지를 지우고 DB 정보도 남기지 않음 | 고르지 않음: A′ 보다 디버깅 정보만 적다 |
| C | 세션의 로그 도구를 막고 운영자가 봄 | 고르지 않음: Vercel 에 값이 그대로 쌓이고 배포 확인을 못 한다 |

A′ 를 고른 이유: 공식적으로 값을 지워 주는 기능이 어디에도 없고(§2), Next·Better Auth·앱 코드의 출력이 모두 `console` 을 거치므로 한 곳에서 "기본 차단, 정한 것만 통과"로 막을 수 있다.

### 4.2 초대 비밀값

| 안 | 내용 | 판정 |
|---|---|---|
| **#** | **링크를 `/invite#<비밀값>` 으로. `#` 뒤는 브라우저 밖으로 나가지 않는다** | **고름(사용자 승인)** |
| 쿠키 교환 | `/invite/<비밀값>` 첫 요청에서 쿠키로 옮기고 경로에서 지움 | 고르지 않음: 첫 요청이 이미 CDN 요청 기록에 남는다 |
| 만료 | 경로는 그대로, 비밀값에 기한 | 고르지 않음: 기한 안에는 그대로 새고, 기록에는 남는다 |

## 5. 설계

### 5.1 로그 거르개 (`src/instrumentation.ts` + `src/lib/log-scrub.ts`)

- `src/instrumentation.ts` 의 `register()` 가 `process.env.NEXT_RUNTIME === "nodejs"` 일 때 거르개를 한 번 설치한다(두 번 설치해도 한 번만 감싼다). edge 런타임 코드는 없다(`proxy.ts` 없음).
- 감싸는 것: `console.error`·`warn`·`log`·`info`·`debug`. 인자마다:
  - **오류**(`util.types.isNativeError` 또는 `instanceof Error`) → 아래 규칙의 글자 한 덩어리로 바꾼다.
  - **배열·평범한 객체** → 안의 오류를 같은 규칙으로 바꾼 사본(깊이 3, 순환 참조 안전). 오류가 아닌 값은 그대로(앱 코드가 넘기는 `{ tripId, dropped }` 같은 것).
  - **글자·숫자 등** → 그대로. 우리 코드와 라이브러리가 쓰는 고정 문구다(§2 검토). 예외: Better Auth 줄(`[Better Auth]:` 태그가 든 글자)은 태그 뒤 문구에서 첫 `: ` 뒤와 큰따옴표 안(`"…"`)을 지운다(`[Better Auth]: Invalid callbackURL: …(지움)`). Better Auth 1.7 의 값을 끼운 error·warn 문구를 모두 훑어보니(`node_modules/better-auth/dist` 에서 `` logger.error(`…${…}`) `` 검색) 값이 `: ` 뒤(`Invalid ${label}: ${url}`, `Invalid origin: …`, `Invalid redirect URL: …`)나 큰따옴표 안(`Provider "${id}"`, `hosted domain (hd) "${hd}"`)에 온다. info 등급에는 `` `Sign-up attempt for existing email: ${email}` `` 이 있다. 관례에 기대는 규칙이라 완전하지 않다(§7). `auth.ts` 의 로그 등급은 기본(`warn`) 그대로 두어 info 줄은 나오지 않는다. (설계자 판단: 빌더 검토에서 나옴)
- 오류 하나를 바꾸는 규칙(남기는 것만 나열, 나머지는 버림):
  - 이름: `error.name` 이 `^[A-Za-z][A-Za-z0-9_.]{0,60}$` 이면 그대로, 아니면 `Error`.
  - 메시지: **버린다.** 단 `LoggableError`(새 클래스, `src/lib/log-scrub.ts`)이면 남긴다. 이 클래스는 코드에 적힌 고정 문구만 받는다(값을 끼워 넣지 않는다는 약속, 리뷰로 지킨다).
  - `code`: 문자열이고 `^[A-Z0-9_]{2,40}$`(Node `ECONNRESET`, SQLSTATE `23505` 등)이면 남긴다.
  - `digest`: React 해시(숫자만)이면 그대로. 그 밖(예: `NEXT_REDIRECT;replace;<경로>;307;`)은 첫 `;` 앞까지만.
  - stack: `^\s+at ` 줄만(코드 위치). 첫 줄(`이름: 메시지`)은 버린다.
  - `DrizzleQueryError`(**이름으로 판별하지 않는다**. 0.45.4 는 `name` 을 정하지 않아 `Error` 로 나온다(§2.1 실험). `instanceof DrizzleQueryError` 또는 문자열 `query` 와 배열 `params` 칸으로 판별): `query`(SQL 문, 값 자리는 `$1`) 를 남긴다(길이 상한 1000자). `params` 는 버린다.
  - Neon 오류(이름 `NeonDbError`): `code`·`constraint`·`table`·`column`·`schema`·`dataType` 만 남긴다(각각 `^[A-Za-z0-9_.$-]{1,100}$` 일 때). `message`·`detail`·`hint`·`where`·`internalQuery`·`position`·`sourceError` 는 버린다.
  - `cause`, `AggregateError.errors`: 같은 규칙으로 재귀(깊이 5).
- 출력 모양(예):
  ```
  DrizzleQueryError digest=1234567890
    query: insert into "trips" (...) values ($1, $2, ...)
      at ...
    cause: NeonDbError code=22P02 table=trips column=title
      at ...
  ```
- 앱 코드의 기존 `throw new Error("고정 문구")` 중 로그에서 읽혀야 할 것(`src/db/index.ts` 의 `DATABASE_URL is not set` 등)은 `LoggableError` 로 바꾼다. 어느 것을 바꿀지는 빌더가 고른다(값을 끼우는 `HTTP ${status}` 같은 것도 상태 코드뿐이면 괜찮다).
- Better Auth 는 `auth.ts`(위험 경로)를 건드리지 않는다. 기본 로거가 `console` 을 거치므로 거르개가 잡는다.
- 거르개 자체가 실패하면(예외) 원래 인자를 찍지 않고 `[log-scrub] 거르기 실패` 한 줄만 찍는다(실패해도 새지 않게).

### 5.2 초대 링크 `/invite#<비밀값>`

- **새 화면 `src/app/invite/page.tsx`**: 서버 컴포넌트 껍데기(제목, `referrer: "no-referrer"` 유지, 외부 스크립트 없음). 비로그인/로그인 여부는 서버가 `getCurrentUser()` 로 정한다(비밀값 없이 알 수 있음).
  - 클라이언트 말단 컴포넌트가 `location.hash` 에서 비밀값을 읽고 형식을 본다(`isInviteToken` 과 같은 규칙. `invite-token.ts` 는 `node:crypto` 를 쓰니 형식 검사만 클라이언트에서 쓸 수 있게 나눈다).
  - 비로그인: 로그인 버튼의 `callbackURL` 을 `/invite#<비밀값>` 으로. Better Auth 1.7 의 상대 경로 검사(`trusted-origins.mjs` 의 `isSafeRelativeURL`)는 `#` 뒤를 허용하므로 거부되어 로그에 찍히지 않는다. 돌아온 뒤 `#` 가 지켜지는지는 구현에서 확인한다(지키지 않으면 로그인 전 `sessionStorage` 에 두고 `callbackURL` 은 `/invite`).
  - 로그인: Server Action `getInvitePreviewAction(token)` 으로 미리보기를 받는다. 결과는 `무효` / `이미 함께함 → 여행 id`(클라이언트가 그 화면으로 이동) / `미리보기(주인 이름, 제목, 기간, 떼어 낸 기록 안내)`. 읽기지만 Server Action 을 쓰는 이유: 비밀값이 요청 본문으로 가야 한다(GET 쿼리는 로그에 남는다). 순서는 `getCurrentUser()` → 형식 검사 → 해시로 조회 → `userId` 로 좁힌 쿼리(지금 `[token]/page.tsx` 의 순서와 같다).
  - 참여 버튼은 지금의 `joinTripAction(token)` 을 그대로 쓴다(본문으로 간다).
  - 불러오는 동안 "불러오는 중…"(사용자 승인).
- **옛 경로 `src/app/invite/[token]/page.tsx`**: 서버에서 `redirect("/invite#<비밀값>")` 만 한다(형식이 틀리면 `/invite`). 옛 링크는 계속 열린다. 그 요청의 경로는 여전히 기록에 남는다. 주인이 링크를 새로 만들면 옛 링크는 꺼진다.
- **링크 만들기**(`invite-link-panel.tsx`): `${origin}/invite#${token}`.
- `auth-buttons.tsx` 의 주석(`/invite/<비밀값>`)을 새 모양으로 고친다.

### 5.3 확인

- 단위 시험 `src/lib/log-scrub.test.mjs`(`npm test`): 가짜 `DrizzleQueryError`(params·cause 포함), `NeonDbError` 모양(detail 포함), `new URL("비밀값")` 오류, `AggregateError`, 순환 객체, 객체 안의 오류, `LoggableError`, digest 두 종류. 출력에 넣은 값 문자열이 없고, 이름·코드·SQL·위치는 있는지 본다.
- 프로덕션 빌드에서 실제 출력 확인: `npm run build && npm start`(`DATABASE_URL` = `dev`). 커밋하지 않는 임시 경로로 (1) DB 쿼리 실패(값을 넣은 insert 를 제약 위반으로), (2) Server Action 안의 처리하지 못한 오류, (3) Route Handler 의 `new URL` 오류, (4) 처리하지 못한 Promise 거부를 일으키고 서버 출력에 넣은 값이 없는지 본다. Better Auth 경로는 단위 시험으로 대신한다(가입 실패를 일부러 만들기 어렵다).
- 카카오톡(사용자 결정, 2026-12-02): 앱 안 브라우저와 "바깥 브라우저로 열기"(`in-app-browser-notice.tsx` 는 `#` 를 포함한 `location.href` 를 넘긴다)가 `#` 뒤를 지키는지는 시험 환경으로 볼 수 없고 세션 브랜치 프리뷰도 막혀 있다. **머지 직후** 사용자가 실제 기기에서 새 링크를 카카오톡으로 열어 본다(#117 에 단계를 적는다). 깨지면 초대 부분(새 `/invite` 화면, 옛 경로의 이동, 링크 만들기)만 되돌리는 수정을 바로 배포한다. 옛 경로가 `/invite#…` 로 보내기만 하면 카카오톡에서 다시 `#` 가 사라지므로, 옛 경로는 서버가 비밀값을 읽는 원래 화면으로 돌아가야 한다. 그래서 초대 부분과 로그 거르개는 커밋을 나눠 초대 부분만 revert 할 수 있게 한다. 거르개는 남긴다. 되돌리면 그 사이 나간 `/invite#…` 링크는 열리지 않으니(옛 배포에는 그 화면이 없다) 주인이 링크를 새로 만들어야 하고, 이 안내는 #117 로 전한다. 그래서 머지 전에 `sessionStorage` 대안은 만들지 않는다.
- 초대 흐름: Playwright 로 비로그인 화면(`/invite#…` 에서 로그인 버튼, `callbackURL` 에 `#` 유지), 옛 경로 → 새 경로 이동, 형식이 틀린 비밀값. 로그인한 참여 흐름은 `dev` 시험 계정이 있으면 보고, 없으면 #117 에 실제로 써 볼 것으로 남긴다.
- 배포 뒤: `get_runtime_errors`·`get_runtime_logs` 로 오류 줄이 새 모양인지 본다(오류가 없으면 확인할 것이 없다는 것만 적는다). Vercel 실행 환경은 `next start` 와 달라(함수 런처) 런처가 직접 찍는 출력은 머지 전에 볼 수 없다. 세션 브랜치 프리뷰는 `vercel.json` 이 막고, 프리뷰는 DB 접속 정보도 받지 않는다(#139). 그래서 머지 전 확인은 `next start` 까지로 하고, 배포 뒤 새는 길이 보이면 되돌리지 않고(되돌리면 거르개 전체가 사라진다) 고친 코드를 새로 배포한다. (설계자 판단)

### 5.4 문서

- `docs/status.md` '알아 둘 것': 로그 거르개 규칙(메시지는 지워진다, 남길 문구는 `LoggableError`), 비밀값을 경로·쿼리에 두지 않는다.
- #142 댓글: 로그에 남는 것(요청 경로·시각·지역, 오류 종류·코드·위치·SQL 문), 남지 않는 것, 남는 위험(옛 초대 링크 경로, `console` 을 거치지 않는 출력).
- 런타임 로그 줄의 `region` 칸이 미국(`sfo1`·`cle1`)으로 나온다. 이것이 함수가 돈 지역인지 요청이 들어온 지역인지는 확인하지 못했다(프로젝트 설정 조회에 함수 지역이 나오지 않음). 국외 이전 항목이라 이 이슈에서 다루지 않고 #147(GCP 서울 리전 이전)에 넘긴다(사용자 결정, 2026-12-02). 이슈를 마칠 때 #147 에 "확인 필요"로 한 줄 남긴다.
- `docs/access-rights.md`: 설계 중 출처를 확인하느라 허용 호스트를 임시로 더했다가 뺐고, 그 한 줄은 기록했다. 이 이슈의 구현 자체는 권한을 바꾸지 않는다.

### 5.5 빌드 로그 (범위 밖, 이미 막혀 있음)

세션은 빌드 로그(`list_deployment_events`)도 읽는다. `instrumentation.ts` 는 빌드·마이그레이션 단계에서 돌지 않는다. 다만 `scripts/migrate.mjs` 는 #139 에서 이미 배포 모드 실패를 SQLSTATE 만 찍게 했다(`src/lib/db-target.ts` 의 `migrationErrorMessage`). 나머지 출력(`migrate: ${error.message}`, 순서 어긋남 안내)은 우리 코드의 고정 문구다. 그래서 이 이슈에서 위험 경로인 `migrate.mjs` 는 고치지 않는다.

## 6. 위험 경로 · 마이그레이션

- 위험 경로를 건드리지 않는다(`src/instrumentation.ts`·`src/lib/log-scrub.ts`·초대 화면은 목록에 없다). `human-approved` 는 필요 없다.
- 마이그레이션 없음. 옛 배포로 되돌리면 거르개와 새 초대 화면이 사라진다. `/invite#…` 링크는 옛 배포에서 열리지 않는다(옛 배포에는 `/invite` 화면이 없어 404). 보안·데이터 손상은 아니므로 롤백 금지선은 아니고, 되돌리면 그 사이 만든 링크를 다시 만들어야 한다는 점만 PR 에 적는다.

## 7. 막지 못하는 것

- `console` 을 거치지 않고 출력에 직접 쓰는 라이브러리(`process.stdout.write`). 지금 쓰는 Next·Better Auth·Drizzle 에서는 찾지 못했다.
- `console.dir`·`console.trace`·`console.table` 은 감싸지 않는다(`console.assert` 는 첫 인자 조건을 두고 나머지를 거른다). Better Auth 줄(`[Better Auth]:` 태그가 든 첫 글자 인자)의 뒷 인자는 글자 값을 모두 `…(지움)` 으로 바꾼다. 함수 값에 붙은 속성, 오류 모양의 평범한 객체, 미리 글자로 만든 값(`String(err)`, 템플릿 글자)은 그대로 지나간다. 지금 앱·Next 서버·Better Auth 어디에도 쓰이지 않는다(리뷰에서 확인).
- 앱 코드가 직접 찍는 글자 줄은 그대로 지나간다(`fx-api.ts` 는 이 PR 에서 고정 문구로 고쳤다. `region-lookup.ts` 는 공개된 Google 지역 ID 를, `holidays-api.ts` 는 공개 API 오류 글자를 찍는다).
- 오류의 메시지를 스택이 만들어진 뒤에 바꾸면(Next 의 `formatServerError` 가 그렇게 한다) 옛 메시지 줄 중 위치가 붙은 프레임 모양(`  at x (a.js:1:2)`) 인 줄이 프레임으로 남을 수 있다.
- 오류가 아닌 값을 던지는 코드(`throw "글자"`, 객체). 앱 코드에는 없다.
- 앱 코드가 고정 문구가 아닌 값을 `console` 에 직접 넘기는 것. 리뷰로 다룬다.
- 라이브러리가 값을 끼운 글자 줄. Better Auth 는 `: ` 뒤를 지우는 규칙으로 줄이지만 관례에 기대는 것이다. 다른 라이브러리는 지금 찾지 못했다.
- Vercel 함수 런처가 Next 를 거치지 않고 직접 찍는 출력(배포 뒤 로그로만 확인할 수 있다).
- 빌드 중 미리 그리기 오류가 빌드 로그에 찍는 값(`register()` 가 빌드에서 돌지 않음을 확인, §2.1).
- 옛 모양 초대 링크의 경로 기록.
- 카카오톡 "바깥 브라우저로 열기" 는 `#<토큰>` 을 포함한 전체 URL 을 커스텀 스킴 쿼리로 카카오 앱에 넘긴다(이전부터 있던 동작이고 토큰을 옮기려면 필요하다).
- `next dev` 는 Server Function 인자를 로그에 찍는다(개발 서버만, 운영 아님).
- Vercel 이 남기는 요청 경로·시각·지역(접속 기록으로 처리방침에 적는다).

## 8. 빌더에게 맡긴 것

- 거르개 출력의 정확한 줄 모양, 깊이·길이 상한 숫자.
- `LoggableError` 로 바꿀 기존 오류 고르기.
- 클라이언트용 비밀값 형식 검사를 어디에 둘지.
- Better Auth `callbackURL` 의 `#` 유지 확인과, 안 되면 `sessionStorage` 로 바꾸기.
- 프로덕션 빌드 확인용 임시 경로의 모양(커밋하지 않는다).

## 9. 근거 출처

설계자 판단이 기댄 외부 근거. 2026-12-02 에 허용 주소를 잠시 넓혀 원문을 직접 읽었다(`docs/access-rights.md`).
- 개인정보의 범위: 「개인정보 보호법」 제2조제1호 나목 "해당 정보만으로는 특정 개인을 알아볼 수 없더라도 다른 정보와 쉽게 결합하여 알아볼 수 있는 정보. 이 경우 쉽게 결합할 수 있는지 여부는 다른 정보의 입수 가능성 등 개인을 알아보는 데 소요되는 시간, 비용, 기술 등을 합리적으로 고려하여야 한다." — https://www.law.go.kr/법령/개인정보보호법/제2조 . 운영자는 DB 를 가지고 있어 여행 번호와 회원을 잇는 정보의 입수 가능성이 높다 → `/trips/<uuid>` 는 개인정보일 수 있다고 본다.
- OAuth 인가 코드: RFC 6749 §4.1.2 "The authorization code MUST expire shortly after it is issued to mitigate the risk of leaks. A maximum authorization code lifetime of 10 minutes is RECOMMENDED. The client MUST NOT use the authorization code more than once." — https://www.rfc-editor.org/rfc/rfc6749#section-4.1.2
- `#` 뒤는 서버로 가지 않음: RFC 3986 §3.5 "the fragment identifier is separated from the rest of the URI prior to a dereference, and thus the identifying information within the fragment itself is dereferenced solely by the user agent" — https://www.rfc-editor.org/rfc/rfc3986#section-3.5 . Referer 에도 들어가지 않음: RFC 9110 §10.1.3 "A user agent MUST NOT include the fragment and userinfo components of the URI reference [URI], if any, when generating the Referer field value." — https://www.rfc-editor.org/rfc/rfc9110#section-10.1.3
- 로그에서 뺄 것: OWASP Logging Cheat Sheet 'Data to exclude' "The following should usually not be recorded directly in the logs, but instead should be removed, masked, sanitized, hashed, or encrypted:" 목록의 "Session identification values", "Access tokens", "Sensitive personal data and some forms of personally identifiable information (PII)" — https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html . 초대 비밀값은 접근 토큰에, 쿼리 값은 개인정보에 해당한다. "기본 차단, 정한 것만 통과" 방식은 이 목록을 지키려는 설계자 판단이다.
- Server Function 은 변경용이고 클라이언트가 하나씩 보낸다: `node_modules/next/dist/docs/01-app/03-api-reference/01-directives/use-server.md` 의 Good to know. 초대 미리보기는 화면당 한 번이라 순차 전송이 문제되지 않는다.
- 되돌리지 않고 고쳐서 배포: `CLAUDE.md` '마이그레이션 PR'(보안·데이터 손상이 되돌림으로 생기면 이전 배포로 되돌리지 않고 고친 코드를 새로 배포)과 같은 원칙.
