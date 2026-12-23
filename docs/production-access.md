# 프로덕션 접근: 막는 장치와 남는 것

세션이 프로덕션 회원 데이터에 닿을 수 있는 길과 그 길을 막는 장치를 정리한 표다(#139, #146). 처리방침(#142)의 안전성 확보조치에 옮길 내용이다. 설계: `docs/superpowers/specs/2026-12-01-operator-access-design.md`. 누가 어떤 권한을 가졌는지와 그 변경 내역은 `docs/access-rights.md`.

`CLAUDE.md` 에 있던 표를 옮겼다(2026-12-03 회고). 세션이 지킬 지시는 `CLAUDE.md` '프로덕션 접근' 에 남아 있다.

| 세션이 닿는 길 | 막는 장치(세션 밖) |
|---|---|
| 세션 환경 변수 | 프로덕션 접속 정보를 두지 않음. `DATABASE_URL` 은 세션 안 로컬 Postgres |
| Neon 커넥터 | 이 저장소의 `.claude/settings.json` deny(`mcp__Neon`, `mcp__Neon__*`). 계정 연결은 다른 프로젝트용(읽기 전용). 이 앱의 Neon 프로젝트는 2026-12-04 삭제했지만, 커넥터가 사용자의 다른 프로젝트에 닿으므로 deny 는 그대로 둔다. **세션 안 장치**라 세션이 그 파일을 고치면 풀린다 — 그래서 `.claude/**` 는 위험 경로이고, 세션은 이 deny 를 지우거나 우회하지 않는다. 개발 DB 는 세션 `DATABASE_URL` 로 다룬다 |
| Vercel 커넥터 | 같은 곳에서 "쓰기/삭제 도구" 묶음 차단(배포 만들기·프로모트·롤백, 환경 변수·프로젝트 수정, 샌드박스). 읽기 전용 중 배포·빌드 로그는 허용. 런타임 로그·오류, 관측 조회·추적, Web Analytics 는 이 저장소 `.claude/settings.json` deny(#142, 세션 안 장치): 요청 주소(여행 번호)·브라우저 정보가 세션을 거쳐 Anthropic(미국)으로 넘어가면 국외 제공이 될 수 있다. 오류는 운영자가 Vercel 화면에서 보고 건수·종류만 알려 준다 |
| Vercel 의 DB 접속 정보 | Cloud SQL(2026-12-04 부터 프로덕션)에는 비밀번호가 없다: 앱은 Vercel Production OIDC → Workload Identity → 앱 서비스 계정 IAM 로그인으로만 붙고, 그 신원은 이 프로젝트의 Production 토큰만 받는다(`infra/iam.tf`). Vercel 변수는 식별자뿐(Sensitive). 옛 Neon 접속 정보는 2026-12-04 통합 연결 해제로 Vercel 에서 없어졌고, Neon 프로젝트도 같은 날 삭제 |
| 프로덕션 비밀 보관함(Secret Manager `vercel-production-*` 11개, 서울, #299) | 로그인 서명 비밀·외부 API 키 등 Vercel Production 비밀의 원본. 읽을 수 있는 것은 운영자(프로젝트 소유자)와, #300 의 처음 설정 뒤에는 승인받은 Actions 신원이 자기 폴더의 것만이다(아래 줄). 앱·시험 서비스 계정과 세션 읽기 전용 계정에는 값을 읽는 역할이 없다. 앱은 보관함을 읽지 않고 지금처럼 Vercel 환경 변수를 읽는다. Terraform 상태·plan 에 값이 남지 않는다 |
| Terraform 을 돌리는 GitHub Actions(#300, `infra/README.md` 'Actions 로 적용하기' 의 처음 설정 뒤부터) | 저장된 열쇠가 없다. 운영자가 GitHub 에서 승인한 작업만 짧은 증명서로 GCP 신원(15분)·Vercel 토큰(10분)을 받는다. 승인은 두 번(plan 앞, 적용 앞)이고 세션의 GitHub 앱에는 승인 권한(Deployments 쓰기)이 없다. `infra/vercel/` 신원은 `main`, `infra/staging/` 신원은 `dev` 의 이 워크플로에서만 통한다. 자기 폴더의 보관함·상태만 읽고, DB 로그인·로그·회원 접속기록 버킷·IAM 쓰기는 없다. 시험 서버 쪽 신원에는 프로덕션 환경 변수·프로젝트 설정 쓰기가 없다. 열쇠를 받기 전 코드 검사(허용 목록)와 적용 전 plan 판정을 지난다. 신원·승인 규칙은 `infra/actions/`(운영자만 적용). 보관함을 읽은 기록은 `default-seoul` 에 30일 남는다 |
| push 로 일어나는 프리뷰 빌드 | DB 접속 정보를 받지 않음: Cloud SQL 신원(Workload Identity)은 Production 토큰만 받음 |
| 옛 프로덕션 비밀번호 | 교체 |
| 통계 주소 | 집계만 돌려주는 코드(위험 경로) |
| GCP 커넥터(`GCP SQL`·`GCP Logging`, 읽기 전용 계정, #146) | 그 계정의 IAM: 보기 역할 + 읽기 도구 이름 허용 목록(`infra/iam.tf`), DB 사용자 아님, 인스턴스 ExecuteSql API 꺼짐. 이 저장소 `.claude/settings.json` 의 `GCP SQL` 쓰기·SQL 실행 도구 deny(세션 안 장치). Data Access(pgAudit)·접속기록 버킷·`default-seoul`(#197)·`_Default` 로그와 회원 접속기록 버킷(Cloud Storage, #164)은 읽지 못함 |
| 회원 접속기록 버킷(Cloud Storage, #164) | 세션 읽기 전용 계정에 이 버킷 권한이 없다(Storage 역할 없음). 앱 서비스 계정은 이 버킷에 파일을 만들기만 한다(`roles/storage.objectCreator`, 보기·지우기 없음). 읽기는 운영자(프로젝트 소유자)만 하고, 그 읽기는 접속기록 버킷에 남는다. 버킷 IAM 정책을 Terraform 이 통째로 정해(authoritative) Google 이 새 버킷에 붙이는 프로젝트 뷰어·편집자 읽기를 지운다 — 프로젝트 Viewer·Editor 역할로는 못 읽는다 |
| GitHub(코드) | `main`·`dev` ruleset(`infra/github/`, #292). `main` 으로 가는 PR(출시·급한 수정)은 늘 사람 승인(PR 머리 커밋에 묶임), `dev` 로 가는 PR 은 통제면(세션 설정·규칙·게이트)만 사람 승인 — 그 밖의 위험 경로는 출시 PR 에서 본다. 승인은 GitHub Environment `human-approval` 의 버튼이고 승인자는 운영자 한 사람이다. 통과 신호는 전용 GitHub 앱이 보낸 것만 규칙이 인정하고, 앱 열쇠는 `dev` 의 워크플로만 읽는다. 세션의 GitHub 앱에는 승인(Deployments 쓰기)·규칙 변경(Administration 쓰기) 권한이 없고, Actions 로 같은 이름의 신호를 보내도 머지가 막히는 것을 2026-12-23 확인했다(#203). 앱 코드는 AI 리뷰(`/code-review`·Codex). 사람의 코드 리뷰는 없다 |
| 시험 서버(Vercel 사용자 지정 환경 `staging`, #292) | 프로덕션과 같은 Cloud SQL 인스턴스지만 시험 서비스 계정은 `trip_planner_staging` 만 쓰고 `trip_planner` 에는 CONNECT 가 없다(PUBLIC 에서 거둠). 연결 5개·`statement_timeout` 15초. 시험 계정 로그인은 시험 서버이고 비밀번호가 32자 이상이고 DB 가 `_staging` 일 때만 등록된다(프로덕션에서는 404). Google 로그인 키를 주지 않아 진짜 사람 계정이 생기지 않는다. 세션은 사용자가 허용 호스트·네트워크 시크릿을 넣은 시험 주소만 열고, 회원 데이터가 없다 |

## 남는 것

- 운영자 본인의 GCP 콘솔·Cloud Shell(프로젝트 Owner. DB 접속·소유자 조작은 접속기록 버킷과 `_Required` 에 남고 `docs/access-log-review.md` 로 점검한다), 세션이 쓴 코드를 통한 의도적 우회(AI 리뷰와 위험 경로 승인으로 다룬다, 사람이 앱 코드를 읽지 않고 구조로도 막지 못함), 런타임 로그에 섞이는 값. 처리방침에 "의도적 우회까지 기술적으로 막는다"고 적지 않는다.
- Vercel 요청·오류 기록(Logs)은 30일 남는다(Pro + Observability Plus). 운영자는 오류 확인·부정 이용 방지에만 보고, 이용 분석(어느 화면을 많이 보나, 기기 비율 등)은 통계 주소와 Web Analytics(#137)의 집계만 쓴다. 처리방침의 '서비스 개선' 목적이 사람을 알아볼 수 없는 집계 통계로 한정돼 있어서다(#194).
- 오류 알림 지표 `app.server_error`(#263)는 서버 오류 개수만 남기고 회원 데이터·속성이 없다. 알림 메일에는 오류 건수만 오고, 내용은 운영자가 Logs 에서 본다.
- 앱 서비스 계정은 회원 접속기록 버킷에 파일을 만들 수 있으므로, 앱이 뚫리면 가짜 기록을 더할 수는 있다(읽거나 지우거나 덮어쓰지는 못한다).
- Projects 스레드는 저장소 `.claude/settings.json` 을 읽지 않아, 위 표의 deny(Neon, `GCP SQL` 쓰기·SQL 실행, Vercel 런타임 로그·관측)가 스레드에는 걸리지 않는다(공식 문서). `GCP SQL` 쓰기·SQL 도구는 claude.ai 에서도 막혀 있어 남는 것은 Vercel 런타임 로그·관측과 Neon(다른 프로젝트용)이다. 2026-12-10~11 에 썼다가 그만 썼다(사용자 결정 2026-12-11, #230). 공식 출시 뒤 다시 쓰려면 스레드를 막을 장치(claude.ai 커넥터에서 그 도구 끄기 등)를 먼저 정한다.
- Vercel 읽기 전용 묶음에는 환경 변수 값을 읽는 도구(`get_project_env`)가 남아 있다. DB 접속 정보와 비밀 키는 모두 Sensitive 라 값이 돌아오지 않는다.
- 시험 서버(#292): 시험 역할은 자기 `statement_timeout` 을 `SET` 으로 풀 수 있고, DB 소유자라 같은 인스턴스의 디스크를 채울 수 있다(코드가 일부러 그래야 생기고, 디스크는 자동 증가로 버틴다 — 받아들임, 설계 §3). 시험 사용자도 역할 이름(운영자 이메일 포함)·DB 이름 목록은 본다(카탈로그, 회원 데이터 아님). 리뷰 전 코드의 잘못이 그날 프로덕션 카카오 무료량을 다 쓸 수 있다(시험용 REST 키를 따로 만들 수 없음, 요금 없이 실패만). 통제면이 아닌 위험 경로의 앱 코드(인증·DB·마이그레이션)는 사람 확인 없이 `dev` 에 들어가 시험 서버에서 돈다 — 프로덕션에는 출시 PR 의 사람 확인을 거쳐야 나간다.
- Actions 의 프로덕션 적용 신원(#300)은 승인된 10분 동안 Vercel 환경 변수(프로덕션과 시험 서버·미리보기, Vercel 이 둘을 나눠 주지 않는다)·프로젝트 설정을 바꿀 수 있어, 앱의 동작을 거쳐 회원 DB 에도 간접으로 닿을 수 있다. 운영자는 코드를 읽지 않으므로 AI 리뷰·코드 검사·plan 요약으로 거른다. 시험 서버 쪽 신원은 지도 프로젝트의 키(프로덕션 지도 키 포함)를 읽고 고칠 수 있다(회원 데이터 아님).
- Actions 가 고장 났을 때(비상 절차) 쓰는 `infra/staging/`·`infra/vercel/` 적용용 Vercel 토큰은 팀 전체 범위라, 운영자가 적용하는 동안(만료 1일, 끝나면 지움)은 프로덕션 환경 변수·배포도 바꿀 수 있다(`docs/access-rights.md`).

## Cloud SQL (프로덕션 DB, 2026-12-04 부터)

- GCP DB 프로젝트의 서울(`asia-northeast3`) Cloud SQL PostgreSQL 18. 자원은 `infra/`(Terraform, 운영자가 Cloud Shell 에서 적용), 운영 절차는 `infra/README.md`, 전환 기록은 `docs/runbooks/2026-12-db-seoul-cutover.md`·#146.
- 운영자 DB 접속은 Auth Proxy + psql 만(Studio 안 씀), 접속기록 점검은 `docs/access-log-review.md`.
- 백업은 서울, 자동 8개(약 8일) + 시점 복원 7일.

## Neon (전환 전 프로덕션 DB — 2026-12-04 삭제)

- 2026-12-04 전환 당일, 쓰기를 멈춘 뒤 Cloud SQL 로 옮기고(행 수 대조) Vercel 통합 연결을 해제한 다음 Vercel Storage 에서 DB 를 지웠다(Neon 프로젝트, `main`·`dev` 브랜치 포함). 기록은 `docs/runbooks/2026-12-db-seoul-cutover.md`·`docs/access-rights.md`·#146.
- Neon 은 지운 프로젝트를 7일 동안 복구용으로 보관한다(검색 요약, 원문 미확인). 그래서 회원 데이터의 싱가포르 사본은 2026-12-11 뒤에 완전히 없어진다. 그 복구는 Vercel 의 Neon 통합이 설치돼 있어야 하고, 같은 통합에 사용자의 다른 프로젝트 DB 2개가 있어 통합 설치는 남긴다.

## 회원 접속기록 버킷 (#164, 운영자 적용 뒤부터)

- 처리방침 새 판 시행일부터 로그인한 회원의 접속(회원 번호·IP·시각, 대체로 10분에 한 줄)과 탈퇴(회원 번호·이메일)를 파일 하나씩으로 남긴다. 서울 Cloud Storage 버킷 `<프로젝트 ID>-member-access`(Terraform 출력 `member_access_bucket`, `infra/member-access.tf`). 그 판이 시행되기 전에는 비어 있다. 설계 `docs/superpowers/specs/2026-12-04-member-access-log-design.md`.
- 보존 93일(잠그지 않음) — 그 전에는 운영자도 지우지 못한다. 93일 뒤 자동 삭제, 소프트 삭제·버전 관리 꺼짐.
- 누가 무엇을: 앱 서비스 계정은 이 버킷에만 만들기(`roles/storage.objectCreator`). 프로젝트 Viewer·Editor 도 이 버킷은 못 읽는다(버킷 IAM 정책이 authoritative, 주 구성원은 앱 서비스 계정과 `projectOwner` 둘뿐. 콘솔에서 손으로 더한 역할은 다음 `apply` 가 되돌린다). 세션 읽기 전용 계정은 권한 없음 — 세션은 이 기록을 읽지 않는다. 운영자는 수사 요청·회원 요구 때만 읽고(`docs/runbooks/member-access-requests.md`), 그 읽기는 Storage DATA_READ 감사로 접속기록 버킷(400일 잠금)에 남아 월간 점검에서 본다(`docs/access-log-review.md` Q4).
