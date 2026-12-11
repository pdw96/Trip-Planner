# 배포 뒤 오류 건수를 Vercel 알림으로 받기 (#263)

2026-12-11. 크기: 작은 변경(코드 두어 곳 + 운영자 화면 설정 + 문서).

## 왜

배포 뒤 런타임 오류 건수는 지금 운영자가 배포 1시간 안에 Vercel 화면(Logs)을 열어 세션에 알려 준다(세션은 런타임 로그·오류 도구가 deny, #142). 배포마다 사람이 해야 해서 운영의 병목이다. 오류가 나면 알림이 오고 나지 않으면 아무것도 오지 않게 해, 운영자가 "알림 없음 = 0건"으로 판단하게 한다.

## 목표 · 비목표 · 실패

- 목표: 지금 운영자가 Logs 에서 세던 오류(5xx 와 앱이 `console.error` 로 남긴 것)가 나면 운영자에게 메일·푸시가 온다. 배포 확인에서 운영자가 Logs 를 여는 일이 없어진다.
- 비목표: 세션이 오류를 읽는 것(#142 그대로, 세션 권한 변경 없음). 오류 내용·종류를 알림에 싣는 것 — 알림이 오면 운영자가 그때 Logs 를 본다. 경고(`console.warn`)를 세는 것.
- 실패(동작해도 실패): 매시 17분쯤 정상으로 나오는 DB 재연결 경고(`[db] 연결 실패 — 커넥터를 새로 만들어 다시 붙는다`, `console.warn`)에 알림이 울리는 것. 지표에 회원 데이터가 실리는 것. 모니터가 꺼졌는데 "알림 없음"을 0건으로 믿는 것.

## 원문과 해석

원문(Vercel 공식 문서, 2026-12-11 확인):
- 요금 표 `Alerts | Not available | Included | Included`(Hobby / Pro / Enterprise) — https://vercel.com/pricing
- 사용자 지정 모니터: 지표 질의(`metric`, `aggregation`, `filter`)와 창(`window`: 5m 등), 임계(`operator: "gt"`, `threshold`). 예시는 `vercel.request.count` · `count` · `httpStatus >= 500` · 20 초과 — https://vercel.com/docs/alerts/configure-alerts
- "Built-in monitors and custom monitors for other metrics still require Observability Plus" — https://vercel.com/docs/alerts
- "Alerts for the team or project stop while Observability Plus is disabled" — https://vercel.com/docs/observability/observability-plus
- 사용자 지정 지표: `metric(name, value, attributes)` (`@vercel/functions`), 이름은 `vercel.` 으로 시작할 수 없고, "Each call records one data point and counts as one Observability event" — https://vercel.com/docs/observability/custom-metrics

해석(Claude):
- 지금 Pro + Observability Plus 라 추가 요금 없이 쓴다. 오류가 드물어 지표 이벤트 비용은 무시할 만하다.
- 앱은 실패를 잡아 한국어 문구를 보이고 `console.error` 만 남기는 곳이 많다(네이버 지역 검색, 문의 저장, 좌표·지역 저장 등). 응답이 200 이라 5xx 지표로는 안 잡힌다. 그래서 5xx 와 앱 오류 지표를 함께 본다.
- 지표에는 숫자만 남고 회원 데이터는 없다. 개인정보가 아니어서 처리방침은 바꾸지 않는다(Vercel 은 이미 로그 처리 위탁처다).

## 방법 비교

1. **5xx 만** — 코드 변경 없이 모니터 하나. 잡아서 처리한 실패를 놓쳐 "알림 없음 = 0건"이 지금보다 좁아진다.
2. **5xx + 앱 오류 지표(사용자 선택, 2026-12-11)** — 로그 거르개가 `console.error` 마다 지표에 1을 남기고, 그 지표에도 모니터를 건다. 지금 Logs 로 세던 범위와 같다. 코드가 위험 경로(로그 거르개·instrumentation)라 `human-approved` 가 필요하다.
3. 기본 '오류 급증' 알림 — 최소 활동 기준이 있어 방문이 적은 이 앱에서는 거의 울리지 않는다("Error counts alone do not guarantee an alert"). 뺐다.

## 설계

### 코드

> **2026-12-12 고침(#266 배포 뒤).** 처음 설계(로그 거르개가 `console.error` 마다 센다)는 Vercel 런타임 안에서 라이브러리 경고(`console.warn`, Google 인증 라이브러리의 `fromJSON` 안내)도 오류로 세었다. 안쪽 호출을 빼는 고침(#266)도 새 배포에서 경고마다 숫자가 올라 듣지 않았다. Vercel 이 console 을 어떻게 감싸는지는 볼 수 없으므로 console 을 가로채 세는 방식을 버리고, 오류를 직접 센다(사용자 선택).

- `src/lib/server-error.ts`: `logServerError(...args)` 는 `console.error` 로 남기고(거르개가 회원 데이터를 지운다, #149) `app.server_error` 에 1을 남긴다. 서버 코드가 잡은 오류는 모두 이것으로 남긴다(`console.error` 를 직접 쓰지 않는다). 지표 모듈을 못 불러오거나 `metric` 이 던져도 로그와 요청은 그대로다.
- `src/instrumentation.ts`: `register()` 가 거르개를 설치하고 지표 모듈을 미리 불러 둔다. Next 공식 `onRequestError` 가 처리되지 않은 요청 오류(렌더·Route Handler·Server Action)마다 한 번 센다. 오류 내용은 Next 가 따로 로그에 남긴다.
- 지표에 속성(attributes)은 붙이지 않는다 — 오류 글자에서 뽑은 값이 회원 데이터일 수 있다. `metric` 은 Vercel 밖(로컬·CI)에서는 아무것도 하지 않는다.
- 알림 메일의 숫자는 건수 추정이다: 잡아서 `logServerError` 로 남긴 뒤 다시 던진 오류는 `onRequestError` 가 또 세어 2가 된다. 실제 건수는 운영자가 Logs 에서 본다.
- 세지 않는 것: 라이브러리가 직접 찍는 `console.error`·`console.warn`, 요청 밖에서 처리되지 않은 예외(프로세스가 죽으면 5xx 로 잡힌다).
- 단위 시험(`src/lib/server-error.test.mjs`): 한 번에 1·속성 없음, 지표 모듈 실패·`metric` 이 던질 때 던지지 않음, `logServerError` 가 그대로 찍고 한 번 셈, `console.warn`·`console.error` 직접 호출은 세지 않음. `onRequestError` 는 로컬 개발 서버에서 페이지 오류 한 번에 한 번, 같은 요청의 `console.warn` 은 0번인 것을 확인했다.

### 운영자 설정 (Vercel → Observability → Alerts → Blank Monitor, Custom, 프로젝트 `trip-planner`)

| 모니터 | 지표 | 집계 · 필터 | 조건 | 창 |
|---|---|---|---|---|
| 서버 오류(5xx) | `vercel.request.count` | count, `httpStatus >= 500`, 화면에서 고를 수 있으면 Production 만 | 0 초과 | 5분 |
| 앱 오류 | `app.server_error` | sum | 0 초과 | 5분 |

- 알림 수단: Vercel Notifications(이메일·푸시). 모니터에 받는 주소를 적는 칸은 없고(보낼 곳은 Vercel Notifications·Slack·계정 웹훅뿐 — `vercel monitors notifications` 문서), 메일은 운영자의 Vercel 계정(개인) 메일로 간다고 본다(Claude 해석, 원문 페이지는 세션 네트워크가 막아 직접 읽지 못함).
- 받는 곳(사용자 결정 2026-12-11): 운영자 전용 Google 계정(`OPERATOR_EMAIL`, #258·#259). 개인 Gmail 에 "Vercel 알림 메일을 운영자 Gmail 로 전달" 필터를 만든다 — 전달 주소 추가·승인 → 시험 알림에 보이는 보낸 사람 주소로 필터. 운영자 Gmail 을 Vercel 팀원으로 더하지 않는다(좌석 요금, 프로덕션 배포·환경 변수에 닿는 권한이 늘어 권한 기록 대상).
- 실제 화면 이름이 다르면 화면을 따르고 세션에 알려 준다. 화면 대신 `vercel monitors add --project trip-planner --body <파일>` 로 넣을 수 있게 세션이 JSON 두 개를 PR 본문에 준비한다.
- 순서: 5xx 모니터와 알림 시험은 머지 전에 해도 된다. 앱 오류 모니터는 머지 배포 뒤 건다. 지표가 한 번도 오지 않으면 화면 목록에 이름이 없을 수 있다 — 그러면 CLI JSON 으로 넣거나, 아래 '지표 등록'으로 먼저 지표를 띄운다.

### 알림이 오는지 시험 (일부러 오류를 내지 않는다)

운영자가 임시 모니터 "요청이 1건이라도 있으면"(`vercel.request.count`, count, 0 초과, 5분)을 걸고 사이트를 한 번 연다 → 메일·푸시가 오면 수단이 동작한다 → 임시 모니터를 지운다. 앱 오류 지표가 실제로 쌓이는지는 첫 실제 오류 때(또는 '지표 등록'의 0 값이) Observability 에 보이는지로 확인한다.

### "알림 없음"을 0건으로 잘못 믿지 않게

- 세션은 모니터 상태를 읽을 수 없다(Vercel MCP 에 모니터 조회 도구가 없고 `vercel api` 는 deny).
- 운영자의 매월 점검(`docs/access-log-review.md`, 매월 첫 평일)에 "Alerts 의 두 모니터가 켜져 있고 Observability Plus 가 켜져 있다"를 한 줄 더한다.
- Observability Plus 를 끄거나 모니터를 지우면 이 절차를 다시 본다(문서에 적는다).

### 문서

배포 확인 문장을 "운영자가 배포 1시간 안에 Logs 를 보고 건수를 알려 준다" → "배포 뒤 1시간 안에 알림이 없으면 0건, 오면 운영자가 Logs 에서 건수·종류를 알려 준다"로 바꾼다: `CLAUDE.md`(62·67·73행 근처), `.claude/rules/migrations.md`(18행), `docs/status.md`('배포' 항목과 '다음 할 일'), `docs/access-log-review.md`(월간 점검 한 줄), `docs/production-access.md`(지표에 회원 데이터 없음 한 줄). 배포 확인 PR 댓글은 "오류: 알림 없음(0건)"처럼 적는다. 운영자가 알려 줄 것이 없으면 세션은 기다리지 않고, 1시간 뒤 운영자가 "알림 없음"이라 한마디 하거나 알림이 오면 알려 준다.

## 만드는 사람에게 남긴 것

- **지표 등록(Claude 의 판단, 필요할 때만)**: 앱 오류 모니터를 걸 때 화면에 `app.server_error` 가 보이지 않으면, 매시간 도는 만료 세션 정리(`/api/internal/purge`)에서 `metric("app.server_error", 0)` 을 남겨 지표를 띄운다(sum 이라 0 은 알림을 울리지 않고, 매시간 지표 경로가 살아 있다는 표시도 된다). CLI JSON 으로 걸 수 있으면 넣지 않는다.
- 지표 이름(`app.server_error`)은 바꿔도 된다(`vercel.` 접두사만 안 됨).
- 위험 경로: `src/lib/log-scrub.ts`, `src/instrumentation.ts`, `.claude/rules/migrations.md`(그리고 지표 등록을 넣으면 `src/app/api/internal/**`) — PR 에 "사람 확인 필요"와 `human-approved` 가 필요하다.
- 권한 기록: 세션·계정 권한 변경이 없어 `docs/access-rights.md` 에 적지 않는다.
