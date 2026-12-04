# 운영자 DB 접속기록 1년 보관 + DB 서울 이전 (#146, #147 의 DB 부분)

2026-12-02. 사용자와 대화로 정함. **사용자 승인(2026-12-02).** 구현 계획: `docs/superpowers/plans/2026-12-02-access-log-seoul-db.md`. 빌더 검토(질문 3개)를 거쳐 사용자 답을 반영했고, 이어서 Terraform·읽기 전용 신원을 더했다(§2, §5.10, §5.11).

## 1. 왜

「개인정보의 안전성 확보조치 기준」(고시 제2026-9호) 제8조①이 2026-10-31 부터 "개인정보처리시스템에 접속한 자(정보주체 제외)"의 접속기록을 1년 이상 보관하라고 한다. 지금 운영자는 Neon 콘솔로 프로덕션 DB 에 들어갈 수 있고, 그 접속은 어디에도 기록되지 않는다. 처리방침(#142)의 안전성 확보조치에는 실제로 하는 조치만 적을 수 있어 #142 전에 갖춘다.

같은 기회에 회원 데이터의 처리·보관 위치를 한국으로 옮긴다(#147). 지금은 서버 함수가 미국 동부(`iad1`), DB 가 싱가포르(Neon `ap-southeast-1`)에 있다.

### 법령 기준 (공식 안내서로 확인, 2026-12-02)

출처: 개인정보보호위원회 「개인정보의 안전성 확보조치 기준 안내서」 2026.11.(발간등록번호 11-1790365-100052-14, 사용자가 받아 줌) 제2조제3호 해설(28쪽 부근), 제8조 해설(91~95쪽), 부록 Q&A 7(151~154쪽). 2024.10 판과도 대조했다.

- **수기 기록은 접속기록이 아니다.** "전자적으로 기록한 것이란 수기로 문서를 작성한 것이 아니라 개인정보처리시스템의 로그(Log) 파일 또는 로그관리시스템 등에 기록한 것을 말한다."
- **필수 항목 5개**: 식별자(접속한 자의 ID), 접속일시(초 단위), 접속지 정보(IP 등), 처리한 정보주체 정보(누구의 정보인지. 여러 명을 쿼리로 처리했으면 그 SQL 문을 기록할 수 있음), 수행업무(검색·열람·조회·입력·수정·삭제·출력·다운로드·로그인·로그아웃·로그인 실패 등).
- **대상**: 접속한 자(정보주체 제외). 운영자 본인도 들어간다. 회원(이용자)의 접속기록은 이 고시가 아니라 통신비밀보호법(3개월) 문제다(Q&A 7-2) — 이 설계 밖(§9).
- **보관**: 1년 이상(5만 명 미만, 고유식별·민감정보 없음, 기간통신사업자 아님). 최소 기간 뒤에도 책임 추적에 충분한 기간을 정해 지킨다.
- **점검**(제8조②): 주기·방법·점검 기준·사후조치를 내부 관리계획으로 정하고 이행한다. "월 1회"는 없어졌다. 방법에는 수동 점검도 있다. 제4조①단서로 1만 명 미만 개인은 내부 관리계획을 생략할 수 있지만 제8조②는 예외가 없어, 점검 기준은 어딘가에 적어 두어야 한다.
- **위·변조 방지**(제8조③): 별도 저장장치 보관, 덮어쓰기 방지 매체(WORM), 무결성 값 별도 보관 등. "임의적인 수정·삭제 등이 불가능하도록 접근 권한을 제한"한다.

## 2. 사용자가 정한 것 (2026-12-02 대화)

- **방법 B: GCP 서울로 DB 를 옮겨 접속기록을 남긴다.** Neon HIPAA 모드(방법 A)는 고르지 않았다(§4).
- **Vercel 함수 지역도 서울(`icn1`)로 바꾼다.** GCP 이전과 떼어 먼저 한다(1단계).
- **앱(서버 코드)은 Vercel 에 남긴다.** 앱까지 GCP 로 옮기는 것은 이번 범위에서 뺀다(사용자: "앱은 우선은 빼자").
- 비용은 사용자의 Google AI Pro 구독에 딸린 **매달 $10 Google Cloud 크레딧**으로 대부분 덮는다(§3 '비용'). **크레딧을 넘는 비용은 매달 $15 까지.** 넘을 것 같으면 멈추고 다시 묻는다. 구독이 끝나도 카드 결제로 계속 간다(§5.9).
- **운영자(소유자)가 pgAudit 를 거치지 않는 길은 '기록 + 점검'으로 다룬다.** 내보내기·복제·백업 복원·기본 사용자 비밀번호 재설정·서비스 계정 빌리기·로그 설정 변경은 Admin Activity 감사 로그(누가·언제·어디서·무엇을)로 남고, 점검 기준에 넣어 본다. 구조로 막지는 않는다(1인 운영이라 비상 계정도 결국 본인). 처리방침에는 "막는다"가 아니라 "기록하고 점검한다"로 적는다(§5.6, §6 '남는 것').
- **이전 작업은 복원 쪽만 기록한다.** Cloud SQL 복원을 기록되는 운영자 계정으로, 덤프는 COPY 형식으로 해서 문장·시각·계정은 남고 회원 값은 남지 않게 한다. Neon 덤프 쪽은 기록 수단이 없어 PR·권한 기록에 적는다(§5.7).
- **GCP 자원은 Terraform 으로 만든다.** 코드는 저장소(`infra/`)에 두고 PR 로 리뷰하며, 적용(`plan`·`apply`)은 **운영자가 Cloud Shell 에서** 한다. CI 에는 GCP 권한을 주지 않는다. 프로덕션을 가리키는 값은 커밋하지 않는 변수 파일에 둔다. 저장소는 공개로 둔다(§5.10). 사용자: "추후에 어차피 terraform 작성할 거".
- **세션용 읽기 전용 신원을 둔다.** 운영자가 만든 별도 Google 계정에 데이터에 닿지 않는 보기 권한만 주고, 그 계정으로 Google 관리형 원격 MCP(Cloud SQL·Cloud Logging)를 claude.ai 사용자 지정 커넥터로 연결한다. 세션에는 키를 두지 않는다(§5.11).
- §8 의 다섯 가지는 제안대로: 가장 작은 공유 코어로 시작, 전환 뒤 24시간 되돌리기 창·Neon 프로젝트는 1주 뒤 삭제, 점검은 매월 1회 + 운영자가 DB 에 들어간 직후, SQL 값(파라미터)은 기록하지 않고 운영자 조회는 값을 문장에 직접 쓰도록 안내, 쓰기 멈춤은 평일 새벽 몇 분.

## 3. 확인한 사실

- **Vercel 함수 지역**: 최신 프로덕션 배포(`dpl_7qaPToKkGMKf56iPy23HaT7Z8jtb`)의 `regions` 가 `["iad1"]`. 프로젝트 설정에 지역 값이 없어 기본값이다. `vercel.json` 의 `regions` 가 프로젝트 설정을 덮어쓰고, Hobby 는 지역 하나를 아무거나 고를 수 있다(Vercel 문서). 정적 파일은 지역과 상관없이 전 세계 CDN 에서 나간다.
- **Neon 에서 접속기록을 남기는 방법은 HIPAA 모드뿐**: Scale 요금제 필요, pgAudit(`all,-misc`, 값 제외) + 콘솔·API 조작 기록. 기록은 지원 요청으로만 받고 보관 기간은 문서에 없다. 조직 HIPAA 는 지원 요청으로만 끄고, 프로젝트 HIPAA 는 끌 수 없다. 우리 Neon 조직(Vercel 관리)에서도 HIPAA 항목이 보이고 막힌 이유는 요금제뿐이다(사용자 화면). Neon 설치에서 고를 수 있는 요금제는 Free·Launch·Scale(Vercel 도구로 확인). 지금은 Free(`free_v3`).
- **개발 DB**: PostgreSQL 18.7, 확장은 `plpgsql` 뿐, 스키마는 `public`·`drizzle`·`neon_auth`. 크기 약 10MB. 앱 코드는 `neon_auth` 를 쓰지 않는다(앱의 Better Auth 는 `public` 의 `user`·`session`·`account`·`verification`).
- **앱 코드의 DB 사용**: `src/db/index.ts` 가 `drizzle-orm/neon-http` + `@neondatabase/serverless` 의 `neon()`. 앱 코드에 `db.batch`·`db.transaction` 이 없다. `@neondatabase/serverless` 는 `src/db/index.ts`, `src/lib/db-target.ts`(주석), `scripts/migrate.mjs`, `scripts/db-reset-dev.mjs` 에서만 쓴다.
- **클라우드 세션의 프록시는 WebSocket 을 통과시키지 않는다**(`scripts/migrate.mjs` 주석). 세션에서 원격 Postgres 로 TCP 접속이 되는지는 확인하지 않았다 — 이 설계는 세션이 원격 DB 에 붙지 않게 하므로 상관없다(§5.5).
- **비용**
  - Google AI Pro 크레딧: "$10 USD per month in GenAI and Google Cloud developer credits". "Cloud credits may be spent on any eligible Google Cloud or Google Maps Platform product." Google Developer Program 에서 혜택을 활성화해야 하고, 크레딧은 활성화한 날 기준 매달 나오며 1년 뒤 사라진다. 결제 계정 하나에만 넣는다(Google Developer Program Benefits FAQ, 2026-12-02 읽음). 할인 제외 목록 현재 판은 열어 보지 못했다(예전 판에 Cloud SQL 일반 사용은 없었다).
  - Cloud SQL 가장 작은 공유 코어는 **매달 $10~15 로 추정**(서울 가격표는 세션에서 열리지 않아 확인 못 함 — 구현 첫 단계에서 확인).
  - 앱이 이미 Google 지도 API 를 쓴다. 같은 결제 계정이면 $10 를 지도와 나눠 쓴다. 사용자가 GCP 콘솔 결제 → 크레딧에서 확인한다.
- **로그 버킷 잠금**(Cloud Logging 문서 "Lock a bucket", 2026-12-02 확인): 잠금은 되돌릴 수 없다. 잠그면 보관 기간을 바꿀 수 없고, 모든 항목이 보관 기간을 채울 때까지 버킷을 지울 수 없다. **콘솔에서는 잠글 수 없고** gcloud·API·Terraform(`google_logging_project_bucket_config.locked`)으로 잠근다. **잠근 버킷이 있어도 프로젝트는 지울 수 있다** — 문서는 실수로 지우지 않게 프로젝트에 lien 을 걸라고 권한다.
- **로그 보관 위치와 요금**(Cloud Logging 문서): Admin Activity·System Event 감사 로그는 `_Required` 버킷에 400일, 바꿀 수 없음. Data Access 감사 로그는 기본으로 `_Default`(30일)에 간다. 30일을 넘겨 보관하는 로그에는 보관 요금이 붙는다.
- **Terraform**(hashicorp/terraform-provider-google 문서): `google_sql_database_instance`(`database_version` 에 `POSTGRES_18` 이 있음 — Cloud SQL 버전 문서는 따로 확인), `google_sql_user`(`CLOUD_IAM_USER`·`CLOUD_IAM_SERVICE_ACCOUNT` 는 비밀번호를 두지 않음), `google_project_iam_audit_config`(`DATA_READ`·`DATA_WRITE`), `google_logging_project_bucket_config`(`retention_days`, `locked`), `google_iam_deny_policy`, `google_billing_budget` 이 있다. Terraform 문서: 상태 파일에 민감한 값이 들어갈 수 있고, GCS 백엔드는 잠금을 지원하며 버킷 버전 관리를 강하게 권한다.
- **Vercel OIDC**(Vercel 문서 "Connect to GCP"): GCP Workload Identity 공급자로 공식 안내가 있다. 토큰은 빌드 때 `VERCEL_OIDC_TOKEN`, 함수 실행 때 `x-vercel-oidc-token` 머리글로 나온다. `sub` 가 `owner:<팀>:project:<프로젝트>:environment:production` 꼴이라 프로덕션만 받게 조건을 걸 수 있다.
- **Cloud SQL Node 커넥터**(README): `pg` 와 IAM 자동 인증(비밀번호 없음)을 지원하고, 자격은 Application Default Credentials 로 찾는다. Vercel OIDC 외부 계정 자격을 넘기는 방법은 확인하지 못했다(§10).
- **Google 관리형 원격 MCP**(Google Cloud MCP 문서): 서비스마다 주소가 있다(Cloud SQL `sqladmin.googleapis.com/mcp`, Cloud Logging `logging.googleapis.com/mcp`). OAuth + IAM 으로 인증하고, claude.ai 사용자 지정 커넥터로 넣을 수 있다(Pro 이상). IAM 거부 정책으로 읽기 전용이 아닌 MCP 도구(`tool.isReadOnly` 가 아닌 것) 호출을 막을 수 있다 — 속성 이름이 문서 판마다 달라 적용 때 확인. Cloud SQL MCP 에는 SQL 실행 도구가 있다.
- **GitHub**: 무료 요금제에서는 비공개 저장소에 ruleset 이 걸리지 않는다(Pro·Team 부터). 비공개로 바꾸면 `main` 보호와 `human-gate` 필수 검사가 풀리므로 저장소는 공개로 둔다.

## 4. 고른 방법과 버린 방법

| 방법 | 내용 | 판단 |
|---|---|---|
| **B. GCP 서울(Cloud SQL) + pgAudit + 잠근 로그 버킷** | DB 를 서울로 옮기고, 사람 계정의 SQL 만 pgAudit 로 남겨 보관 기간을 잠근 버킷에 400일 보관 | **고름.** 기록을 직접 검색·점검하고 보관 기간을 우리가 정해 잠근다. 국외 이전(#147)도 함께 줄어든다. 크레딧으로 매달 부담이 작다 |
| A. Neon Scale + HIPAA 모드 | 요금제만 올려 Neon 이 기록을 남기게 | 버림. 빠르지만 기록을 지원 요청으로만 받고 1년 보관이 확인되지 않는다. HIPAA 를 켜면 옮기기 전까지 Scale 에 묶이고, 크레딧이 적용되지 않는다(Vercel 결제) |
| 앱 안 "운영자 조회 화면"이 기록을 남김 | 콘솔 대신 앱 경로로만 조회 | 버림. 기록 저장소도 운영자 소유라 제8조③(임의 삭제 불가)을 채우기 어렵고, 콘솔 접근이 그대로 남는다 |
| 수기 기록 | 접속할 때마다 운영자가 적음 | 버림. 안내서가 접속기록으로 인정하지 않는다 |
| 앱까지 GCP(Cloud Run) | 서버 코드도 서울 GCP 로 | 이번 범위 밖(사용자 결정). 프리뷰 배포·배포 흐름·주소(`*.vercel.app`)·CDN 을 다시 만들어야 한다. 함수 지역을 서울로 바꾸면 "처리 위치가 한국"이라는 큰 효과는 얻는다 |

GCP 자원을 만드는 방법:

| 방법 | 판단 |
|---|---|
| **Terraform 코드는 저장소, 적용은 운영자(Cloud Shell)** | **고름.** 설정이 코드·리뷰로 남아 안전성 확보조치의 근거가 되고, 나중에 import 할 일이 없다. CI 에 GCP 권한이 없어 세션이 워크플로를 고쳐 권한을 쓰는 길이 생기지 않는다 |
| 콘솔에서 손으로 | 버림. 나중에 Terraform 으로 갈 때 다시 가져와야 하고, 버킷 잠금은 콘솔에서 되지도 않는다 |
| Terraform 을 CI(GitHub OIDC)가 적용 | 지금은 버림. 세션이 GitHub 에서 사용자 계정으로 움직여(#139) 워크플로를 고친 PR 이 CI 의 GCP 권한을 쓸 수 있다. 함께 일하는 사람이 생기면 `main`·Environment 승인으로 묶어 다시 본다 |
| 저장소를 비공개로 | 버림. 무료 요금제에서 ruleset·CodeQL·비밀 값 검사가 꺼진다. 프로덕션 값은 커밋하지 않는 변수 파일로 해결한다 |

세션이 GCP 를 읽는 방법:

| 방법 | 판단 |
|---|---|
| **별도 저권한 Google 계정 + Google 관리형 원격 MCP(사용자 지정 커넥터)** | **고름.** 세션에 키가 없고(토큰은 claude.ai 가 보관), 권한은 그 계정의 IAM 보기 권한으로 끝난다 |
| 운영자 본인 계정으로 원격 MCP 연결 | 버림. 소유자 권한 그대로라 SQL 실행·내보내기까지 닿는다 |
| 로컬 gcloud MCP + 서비스 계정 키 | 버림. 키가 세션 환경(평문 변수)에 남고, MCP 의 차단 목록은 권한 경계가 아니다 |
| 읽기 권한 없이 운영자가 결과를 붙여 줌 | 대안. 원격 MCP 가 이 세션에서 안 뜨면 이 방법으로 간다 |

## 5. 설계

두 단계, 두 PR 이상으로 나눈다.

### 5.1 1단계: Vercel 함수 지역을 서울로

- `vercel.json` 에 `"regions": ["icn1"]` 를 더한다(위험 경로 → `human-approved`). 대시보드 설정 대신 파일로 두어 git·리뷰에 남긴다.
- 확인: 머지 뒤 프로덕션 배포의 `regions` 가 `["icn1"]`, READY, 런타임 오류 없음, 통계 주소 200. 주요 화면 응답 시간을 바꾸기 전후로 재어 PR 댓글에 남긴다(예: 홈·여행 화면 TTFB 몇 번).
- 함수와 DB(아직 싱가포르)의 거리가 줄어 2단계 전에도 빨라질 것으로 본다.
- 이 단계는 DB 와 상관없이 되돌릴 수 있다(`regions` 를 지우면 `iad1`).

### 5.2 2단계 개요: Cloud SQL 서울

- GCP 프로젝트 하나(운영자 소유), 결제 계정은 크레딧이 들어가는 계정.
- Cloud SQL for PostgreSQL, 지역 `asia-northeast3`(서울), 단일 영역, 가장 작은 공유 코어부터(§8-1 사용자 결정). 메이저 버전은 Neon 과 같은 18 을 우선하고, Cloud SQL 이 18 을 지원하지 않으면 지원하는 가장 높은 버전으로 하고 덤프·복원 호환을 확인한다(빌더).
- 백업 위치는 인스턴스와 같은 `asia-northeast3` 로 못박는다(구현 때 더함, 2026-12-03). 정하지 않으면 가까운 멀티 리전(asia)에 저장돼 회원 데이터 사본이 한국 밖에 생긴다. 주문형 백업도 위치를 준다. 시점 복원용 트랜잭션 로그는 Cloud Storage(`transactionalLogStorageState = CLOUD_STORAGE`)에 있고, 공식 문서(Cloud SQL for PostgreSQL "Backup options" 의 Transaction log retention)가 "Transaction logs are stored in your instance's storage location" 이라 적는다 — 백업 위치가 아니라 인스턴스 위치(`asia-northeast3`)다(2026-12-03 확인). 같은 문서는 보관 백업 수를 로그 보관 일수보다 하나 많게 두기를 권한다(같으면 6~7일치만 남는다). 그래서 보관 백업을 8개로 둔다(로그 7일, 2026-12-03).
- 자동 백업·시점 복원은 켠다. 보관 기간은 처리방침(#142)의 "백업에 남는 기간"이 되므로 짧게 두고 #142 에 적는다. 하루 1개씩 8개라 약 8일(시점 복원 로그는 7일).
- 앱 연결·운영자 접속·접속기록·이전 절차는 아래.

### 5.3 앱(Vercel)에서 Cloud SQL 로 연결

목표: DB 를 인터넷 전체에 열지 않고, 오래 사는 비밀 값을 되도록 Vercel 에 두지 않는다.

- **우선안**: Cloud SQL Node.js Connector(`@google-cloud/cloud-sql-connector`) + Vercel OIDC 페더레이션(Google Workload Identity Federation). Vercel 함수가 짧게 사는 토큰으로 서비스 계정을 빌려 쓰고, 인스턴스는 승인된 네트워크 없이 공개 IP 만 둔다(커넥터는 IAM 으로 인증한 mTLS 터널로 붙는다). 앱 DB 사용자도 IAM 서비스 계정 사용자로 하면 DB 비밀번호가 없다.
- **대안**(우선안이 Vercel·Next 16 에서 안 되면): 같은 커넥터 + 서비스 계정 키(JSON)를 Vercel Production 에 **Sensitive** 로. 그래도 안 되면 공개 IP + SSL 필수 + 강한 비밀번호 + 승인된 네트워크 `0.0.0.0/0`(가장 약함, 이 경우 PR 에 위험을 적는다).
- 어느 쪽이든 Vercel Production 에만 둔다. 프리뷰 빌드는 지금처럼 DB 접속 정보를 받지 않는다(#154). OIDC 페더레이션은 Workload Identity 공급자 조건으로 이 프로젝트의 Production 환경 토큰만 받는다(설계자 판단).
- 드라이버: `drizzle-orm/neon-http` → `drizzle-orm/node-postgres`(`pg`). 서버리스라 함수 인스턴스당 풀 크기를 작게(1~2) 하고 쉬는 연결을 닫는다(Vercel Fluid compute 면 `@vercel/functions` 의 `attachDatabasePool` 을 검토). 공유 코어의 최대 연결 수 안에 들어오는지 확인한다(빌더).
- `src/db/index.ts` 의 "프로덕션 빌드는 접속 정보가 없으면 멈춤 / 그 밖은 첫 쿼리에서 확인"(#154) 동작은 유지한다.
- 앱의 DB 역할 권한은 지금과 같게 둔다(앱과 마이그레이션이 같은 소유자 역할). 역할 분리는 이번 범위 밖(§9).
- 서버 로그 거르개(`src/instrumentation.ts`·`src/lib/log-scrub.ts`, #149)가 `pg`·커넥터 오류 모양에서도 정한 칸만 남기는지 확인하고 맞춘다(위험 경로, 설계자 판단).

### 5.4 마이그레이션 적용

- 원칙은 그대로: 프로덕션 적용은 머지 뒤 Vercel 프로덕션 빌드(`vercel-build` → `scripts/migrate.mjs --deploy`)만. 잠금(`pg_advisory_xact_lock`), 날짜 순서 검사(`planMigrations`), 배포 모드의 오류 문구(SQLSTATE 만)도 그대로.
- `scripts/migrate.mjs`·`scripts/db-reset-dev.mjs` 를 Neon HTTP 에서 `pg`(+ 프로덕션은 커넥터)로 바꾼다. 트랜잭션은 HTTP 배열 대신 하나의 연결에서 `BEGIN … COMMIT`.
- `src/lib/db-target.ts`: 배포 대상은 Vercel 프로덕션 빌드의 Cloud SQL 접속 설정, 개발 대상은 **세션 안 로컬 Postgres**(§5.5)로 판정을 바꾼다. Neon 엔드포인트 id 판정(`DEV_ENDPOINT_IDS`, `-pooler`)은 지운다. 판정이 틀리면 붙기 전에 멈추는 성질과 단위 시험은 유지한다.
- 빌드 단계에서도 커넥터·OIDC 가 동작하는지 확인한다(빌드는 함수와 다른 곳에서 돈다).

### 5.5 개발 DB: 세션 안 로컬 Postgres

- Neon `dev` 브랜치를 대신해 클라우드 세션 컨테이너 안에서 PostgreSQL(가능하면 18)을 띄운다. 클라우드 환경 설정 스크립트에서 설치하고, 세션 `DATABASE_URL` 을 `localhost` 로 바꾼다.
- 세션은 프로덕션 인스턴스에 닿는 네트워크도 접속 정보도 갖지 않는다(#139 원칙 유지). Neon `dev` 브랜치는 이전이 끝나면 Neon 프로젝트와 함께 지운다.
- `npm run db:migrate`·`db:reset:dev`·시험 데이터 스크립트가 로컬에서 돈다. `CLAUDE.md` 의 Neon 관련 문단을 고친다.
- 클라우드 환경 변경(설정 스크립트, `DATABASE_URL`)은 세션이 제안하고 사용자가 승인 카드로 허용한다. `docs/access-rights.md` 에 적는다.

### 5.6 운영자 접속과 접속기록

**운영자가 DB 에 들어가는 길은 하나**: GCP 콘솔의 Cloud SQL Studio(또는 같은 IAM 사용자로 Cloud SQL Auth Proxy + psql). 운영자 Google 계정을 **IAM 데이터베이스 사용자**로 만들고, 비밀번호 사용자(앱·소유자)의 비밀번호는 운영자도 쓰지 않는다(Studio 로그인은 IAM 으로).

- 구현 때 바꿈(2026-12-03, 사용자 결정): **Auth Proxy + psql 만** 쓰고 Studio 는 쓰지 않는다. 첫 적용에서 Studio 로그인 기록(`cloudsql.instances.login`)에 `requestMetadata.callerIp` 가 없어 접속지를 남기지 못했다. 규칙과 점검은 `docs/access-log-review.md`.

- 운영자 IAM DB 사용자에게는 데이터 조회·수정에 필요한 권한(`public` 스키마의 읽기·쓰기)만 주고 `cloudsqlsuperuser` 에는 넣지 않는다. 그래서 자기 `pgaudit.log` 를 끄려면 기본 사용자(`postgres`)가 필요하다(설계자 판단).
- 기본 사용자 `postgres` 의 비밀번호는 만들 때 무작위로 정하고 어디에도 저장하지 않는다. 다시 쓰려면 비밀번호를 재설정해야 하고, 재설정은 Admin Activity 로그에 남아 점검에서 본다.

**pgAudit 범위**: 인스턴스 플래그 `cloudsql.enable_pgaudit=on`, 확장 생성. 전역 `pgaudit.log = 'none'`(앱 쿼리는 남기지 않음), 사람 사용자에게만 `ALTER ROLE "<운영자 IAM 사용자>" SET pgaudit.log = 'all'`. 값(파라미터)은 남기지 않는다(`pgaudit.log_parameter = off`). 연결·연결 끊김도 남기도록 `log_connections`·`log_disconnections` 를 켠다(로그인·로그아웃).

**필수 항목 5개를 어디서 채우나** (빌더가 실제 로그로 확인):

| 항목 | 출처 |
|---|---|
| 식별자 | pgAudit 줄의 DB 사용자(= 운영자 Google 이메일), Cloud Audit Logs 의 `principalEmail` |
| 접속일시 | 로그 항목 시각 |
| 접속지 정보 | Cloud Audit Logs 의 `callerIp`(Admin API 호출, IAM 로그인). pgAudit 줄의 클라이언트 주소는 Studio 경유면 Google 내부 주소일 수 있다. → Studio 로그인에는 `callerIp` 가 없었다(2026-12-03). 전환 날(2026-12-04) 확인: `postgres.log` 의 `host=` 는 늘 `[local]`, Auth Proxy 의 IAM 로그인에도 `callerIp` 가 없다. 접속지는 Auth Proxy 가 부르는 `cloudsql.instances.connect`(Admin Activity)의 `callerIp` 로 남고, 같은 계정의 로그인과 시각으로 잇는다. pgAudit 의 `request.user` 는 `SET ROLE` 뒤에도 접속한 사람이다 |
| 처리한 정보주체 정보 | pgAudit 의 SQL 문(값 제외라 `WHERE id = $1` 형이면 대상이 안 보일 수 있다 — Studio 에서 직접 친 리터럴은 문장에 남는다. 부족하면 §8-4) |
| 수행업무 | pgAudit 의 문장 종류(READ/WRITE/DDL)와 문장, 로그인·로그아웃 |

**보관과 위·변조 방지**:
- Cloud SQL 의 pgAudit 기록은 Data Access 감사 로그로 Cloud Logging 에 간다. 프로젝트에서 Cloud SQL Data Access 감사 로그를 켠다.
- 로그 라우터 싱크로 이 인스턴스의 Data Access 로그(pgAudit)와 관련 Admin Activity 로그를 **전용 로그 버킷**(서울 지역)에 보낸다. 보관 기간 **400일**(1년 + 여유), **버킷 잠금(locked)**. 잠그면 보관 기간을 줄이거나 기간 전에 버킷을 지울 수 없고(프로젝트 소유자 포함), Cloud Logging 의 로그 항목은 고칠 수 없다. 잠금은 되돌릴 수 없고 콘솔에서는 안 되므로 Terraform 으로 보관 기간을 정한 뒤 잠근다.
- 프로젝트째 지우는 것을 막으려고 프로젝트에 **lien** 을 건다(`google_resource_manager_lien`). 소유자는 lien 을 풀 수 있으므로 lien 해제·프로젝트 삭제 요청도 점검 기준에 넣는다.
- `_Default` 로 가는 Data Access 로그는 제외 필터로 중복 보관을 피할지 빌더가 정한다(사람 사용자만 기록해 양이 적다).
- Admin Activity 로그는 기본 `_Required` 버킷에 400일 보관된다(바꿀 수 없음). 그래도 전용 버킷에 같이 모아 점검을 한곳에서 한다.
- 비용: 사람 사용자만 기록하므로 양이 매우 적다. Cloud Logging 무료 범위 안으로 본다(빌더 확인).

**점검**(제8조②): 기준을 `docs/access-log-review.md`(새 문서)에 적는다 — 주기(매월 1회 + 운영자가 DB 에 들어간 직후), 방법(로그 탐색기 저장 쿼리로 수동 점검), 점검 기준(안내서 비정상 행위 예시: 운영자 외 계정, 업무시간 밖, 낯선 IP, 대량 조회·다운로드·삭제), 사후조치(사유 기록, 필요하면 비밀번호·권한 교체, 유출이면 신고).
- **pgAudit 를 거치지 않는 소유자 조작도 점검 기준에 넣는다**(사용자 결정): Cloud SQL 내보내기·가져오기·복제·백업 복원, 사용자 생성·비밀번호 재설정, 플래그 변경(pgAudit·로그), 서비스 계정 키 생성·가장(impersonation), IAM 정책 변경, 로그 싱크·제외 필터·버킷 변경. lien 해제·프로젝트 삭제 요청도 넣는다. 모두 Admin Activity 감사 로그(`_Required` 400일, 끌 수 없음)에 남는다. → 확인(2026-12-03): Cloud SQL 사용자 생성·`postgres` 비밀번호 재설정은 `_Required` 에 보이지 않았다. 접속기록 버킷의 Data Access 쪽을 전환 날 본다(`docs/access-log-review.md` '알려진 빈틈'). 서비스 계정 가장처럼 Data Access 에만 남는 것은 빌더가 확인해 필요한 Data Access 로그(IAM)를 켠다. 점검 결과는 같은 문서에 날짜·결과 한 줄씩(내용 없이). 1인 운영이라 "별도 부서 점검"은 할 수 없음을 적는다.

### 5.7 이전 절차 (운영자 콘솔 작업 위주)

세션은 프로덕션 접속 정보를 다루지 않는다. 세션이 단계별 안내와 명령(접속 정보 자리는 비워 둠)을 준비하고 운영자가 실행한다. 데이터가 약 10MB 수준이라 복사는 몇 분이다.

1. **준비(운영자)**: GCP 프로젝트·결제 계정·크레딧 연결 확인, Terraform 상태 버킷 → `infra/` 를 `terraform apply`(Cloud SQL 인스턴스, 운영자 IAM 사용자, pgAudit·Data Access 로그, 로그 버킷·싱크, lien, 서비스 계정·Workload Identity 풀, 예산 알림, 읽기 전용 신원) → 로그가 버킷에 들어오는 것을 확인한 뒤 `locked = true` 로 다시 적용(§5.10).
2. **구조 확인(세션)**: 코드 PR(드라이버·커넥터·마이그레이션 스크립트·대상 판정)은 로컬 Postgres 로 시험. 이 PR 은 머지해도 Vercel 접속 설정이 Neon 이면 Neon 으로 돌아야 한다 — 두 DB 를 모두 지원하거나, 아니면 PR 머지와 전환을 같은 시점에 묶는다(빌더가 정하되 "옛 코드와 새 DB" 판정을 PR 에 적는다).
3. **쓰기 멈춤(운영자)**: 회원이 적은 시간에 Neon DB 를 읽기 전용으로(`ALTER DATABASE … SET default_transaction_read_only = on` 후 연결 재시작). 그동안 앱의 쓰기는 오류가 난다(한국어 오류 문구로 보이는지 확인). 몇 분 예상.
4. **복사(운영자, Cloud Shell)**: `pg_dump` 로 Neon 의 `public`·`drizzle` 스키마만 덤프(`neon_auth` 제외) → Cloud SQL 로 복원. 행 수 대조(테이블별 개수만 세션에 알려 줌).
   - **복원은 기록되는 운영자 IAM 사용자로**(사용자 결정). pgAudit 를 먼저 켜 두고, 덤프는 **COPY 형식**(`pg_dump` 기본. `--inserts`·`--column-inserts` 금지)으로 만든다. 그러면 `COPY … FROM stdin` 문장·시각·계정만 남고 회원 값은 지울 수 없는 버킷에 들어가지 않는다. 복원 경로(`psql` 직접 또는 GCS 경유 `gcloud sql import`)는 이 조건을 지키는 쪽으로 빌더가 고른다(`gcloud sql import` 는 가져오기 사용자를 지정해야 함).
   - 덤프 파일은 Cloud Shell 안에서만 다루고 복원 뒤 지운다(GCS 를 거쳤으면 객체도 지운다).
   - Neon 쪽 덤프는 기록 수단이 없다. 언제 누가 무엇을 덤프했는지 PR 댓글과 `docs/access-rights.md` 에 남긴다(접속기록으로 인정되는 것은 아님).
5. **전환(운영자)**: Vercel–Neon 통합 연결을 끊고, Vercel Production 에 Cloud SQL 접속 설정을 Sensitive 로 넣고 재배포. 세션이 READY·런타임 오류·통계 주소(숫자가 이전 전과 같은지)를 확인.
6. **되돌리기 창**: 문제가 나면 Neon 읽기 전용을 풀고 Vercel 설정을 Neon 으로 되돌려 재배포. 전환 뒤 Cloud SQL 에 들어간 쓰기는 잃는다 — 그래서 되돌리기는 전환 직후 짧게만(§8-2). 그 뒤로는 Cloud SQL 에서 고친다.
7. **정리(운영자)**: 되돌리기 창이 지나면 Neon 프로젝트 삭제(백업 포함). Neon 커넥터·`.claude/settings.json` 의 Neon deny 는 다른 프로젝트용 연결이라 그대로 둔다. Vercel 의 Neon 통합 설치를 지울지는 운영자가 정한다(다른 DB 가 없으면 지움).

### 5.8 권한과 기록

- `docs/access-rights.md` '지금 권한' 표를 Cloud SQL 기준으로 고친다: 운영자(GCP 프로젝트 소유자, IAM DB 사용자), 앱(서비스 계정), 프로덕션 빌드(같은 서비스 계정 또는 마이그레이션용), Claude 세션(로컬 DB, GCP 는 읽기 전용 신원의 커넥터로 설정·관리 기록·비용만 — Data Access·DB 접속 없음).
- 변경 내역에 각 단계(인스턴스 생성, IAM 사용자, 서비스 계정·WIF, 읽기 전용 신원·커넥터·거부 정책, Vercel 환경 변수, 통합 해제, Neon 삭제, 클라우드 환경 변경·허용 호스트)를 한 줄씩. 이 설계 대화에서 잠시 연 호스트(아래)도 적는다.
- 설계 대화 중 세션 환경 허용 호스트를 두 번 잠시 바꿨다: `www.pipc.go.kr`·`pipc.go.kr`·`www.law.go.kr`·`business.cch.com` 추가 후 제거, `pipc.go.kr` 추가 후 제거(안내서 원문 확인, 사용자 요청). 이 설계 PR 에서 기록한다.

### 5.9 비용 관문

- 구현 첫 단계에서 서울 Cloud SQL(가장 작은 공유 코어)·백업·Cloud Logging 가격을 공식 가격표로 확인하고, 지도 API 와 같은 결제 계정인지 본다. 크레딧 $10 를 빼고 매달 $15 를 넘을 것 같으면 **멈추고 사용자에게 다시 묻는다.**
- 결제 계정에 예산 알림을 건다(크레딧 적용 전 금액 기준 $25 = 크레딧 $10 + 상한 $15, 50%·90%·100%. 결제 계정 통화가 원화라 ₩34,000 으로 건다).
- 구독이 끝나 크레딧이 끊겨도 카드 결제로 계속 간다.
- 버킷 잠금: 로그가 버킷에 들어오는 것을 확인한 직후 잠근다(제8조③을 처음부터 지키려고). 잠근 버킷은 보관 기간이 찰 때까지 지울 수 없지만 **프로젝트째 지우면 기록도 사라질 수 있어** 프로젝트에 lien 을 건다(§3 '로그 버킷 잠금'). 나중에 GCP 를 떠나도 마지막 기록부터 400일 동안은 DB 를 지운 뒤 기록만 남은 프로젝트로 둔다(요금은 거의 0).

### 5.10 Terraform

- 위치: `infra/`(새 폴더). **위험 경로에 `infra/**` 를 더한다** — `.github/scripts/human-gate.mjs` 를 고치는 일이라 그 PR 자체도 `human-approved` 가 필요하다.
- 범위: GCP 프로젝트 안의 자원 — Cloud SQL 인스턴스(플래그·백업·IAM 인증), IAM DB 사용자(운영자·앱 서비스 계정), 서비스 계정과 Workload Identity 풀·공급자(Vercel 프로덕션만), Data Access 감사 로그 설정, 로그 버킷(400일·잠금)·싱크, 프로젝트 lien, 예산 알림, MCP 쓰기 도구 거부 정책, 읽기 전용 신원의 IAM 바인딩(§5.11). 프로젝트·결제 계정 연결과 상태 버킷은 처음 한 번 운영자가 만든다(Terraform 이 자기 상태 버킷을 만들 수는 없음).
- **GCP 프로젝트는 둘**(구현 때 정함, 2026-12-03 사용자와 확인): 지도 API·앱 Google 로그인이 있는 기존 프로젝트와 별도로 DB 프로젝트를 만들었다. 결제 계정은 하나. 이유: ① OAuth 동의 화면은 프로젝트당 하나라, 앱 Google 로그인(프로덕션 게시)과 세션 커넥터(테스트 상태, 읽기 전용 계정만)를 함께 둘 수 없다. ② 잠근 접속기록 버킷과 lien 이 지도 API 프로젝트를 묶지 않게. ③ 세션 신원의 권한과 접속기록 범위를 DB 로 한정. ④ 브라우저에 드러나는 지도 키와 회원 DB 를 떼어 둠. Cloud SQL 인스턴스와 잠근 버킷은 다른 프로젝트로 옮길 수 없어 이제 합치지 않는다.
- 범위 밖: 데이터 이전(§5.7)과 DB 안의 권한·`ALTER ROLE … SET pgaudit.log`(SQL. 운영자가 Studio 에서 실행하고 그 실행도 기록된다 — Terraform 으로 할지는 빌더가 정함), 기본 사용자 비밀번호(콘솔에서 무작위로).
- **적용은 운영자**: Cloud Shell 에서 `terraform plan` → 출력을 세션에 붙여 줌(회원 데이터 없음) → 세션이 검토 → `terraform apply`. 세션과 CI 는 GCP 자격이 없어 적용하지 못한다.
- **공개 저장소**: 프로젝트 ID·번호, 인스턴스 이름, 운영자·읽기 전용 계정 이메일, Vercel 팀 이름처럼 프로덕션을 가리키는 값은 변수로 두고, 값 파일(`*.tfvars`)과 백엔드 설정 값은 커밋하지 않는다(`.gitignore`). 저장소에는 `*.tfvars.example`(자리표시만).
- **상태 파일**: 운영자 프로젝트 안의 GCS 버킷(버전 관리 켬, 공개 접근 막음). Terraform 이 비밀 값을 만들지 않게 한다 — `root_password` 와 비밀번호 사용자를 Terraform 에 두지 않고, 서비스 계정 키도 만들지 않는다. 그래서 상태 파일에 비밀이 없다.
- 실수 방지: 로그 버킷·인스턴스에 `deletion_policy = "PREVENT"`·`deletion_protection = true`.
- 세션의 검사: 클라우드 환경 설정 스크립트로 Terraform CLI 를 깔고 `terraform fmt -check`·`validate` 를 돌린다. `registry.terraform.io`·`releases.hashicorp.com` 허용이 필요하다(승인 카드, `docs/access-rights.md` 기록). 허용되면 HashiCorp 의 Terraform MCP 플러그인(레지스트리 문서 검색, GCP 자격 없음)도 쓸 수 있다 — 선택.
- 나중에 함께 일하는 사람이 생기면 CI 적용(GitHub OIDC + `main`·Environment 승인)으로 넘어간다(§9).

### 5.11 세션용 읽기 전용 신원

- 운영자가 **별도 Google 계정**을 만든다(운영자 본인 계정을 쓰지 않음). 2단계 인증을 켠다.
- 그 계정에 주는 권한(Terraform): Cloud SQL Viewer(인스턴스 설정·플래그·사용자 이름·백업 목록. 접속·내보내기 없음), Logs Viewer(Admin Activity·싱크·버킷 설정), 결제 계정의 Billing Viewer. **주지 않는 것**: Private Logs Viewer(Data Access = pgAudit 문장), DB 로그인(IAM DB 사용자로 만들지 않음, `cloudsql.instances.connect` 없음), 프로젝트 기본 역할(뷰어 포함).
- Logs Viewer 가 전용 버킷의 Data Access 기록까지 읽게 되는지 확인한다. 읽히면 그 버킷 접근을 로그 뷰 단위로 빼거나 Logs Viewer 대신 더 좁은 권한을 쓴다(빌더).
- 프로젝트에 **읽기 전용이 아닌 MCP 도구 호출 거부 정책**(이 계정 대상)을 건다. 이중 장치다. → 구현 때 바꿈(2026-12-03): 거부 정책은 조직이 있어야 만들 수 있어, 도구 호출 권한(`roles/mcp.toolUser`)을 읽기 도구 이름 허용 목록 조건으로만 준다(계획 Task 7).
- 연결: Google 관리형 원격 MCP 중 Cloud SQL(`sqladmin.googleapis.com/mcp`)·Cloud Logging(`logging.googleapis.com/mcp`)을 claude.ai 사용자 지정 커넥터로, 운영자가 만든 OAuth 클라이언트로 이 계정이 로그인한다. 토큰은 claude.ai 가 보관하고 세션 환경에는 키가 없다.
- `.claude/settings.json` 에서 이 커넥터의 쓰기·SQL 실행 도구를 deny 로 막는 것도 검토한다(세션 안 장치, 위험 경로).
- 쓰임: 이전 중 설정 확인(플래그, 버킷 잠금, 싱크, lien, 예산), 이후 설정 변경 검토. 접속기록 점검 자체는 운영자가 콘솔에서 한다(Data Access 를 세션이 읽지 않음).
- 원격 MCP 커넥터가 클라우드 세션에 뜨지 않으면 이 신원은 만들지 않고 "운영자가 결과를 붙여 줌"으로 간다.

## 6. 목표 · 비목표 · 반목표

- 목표
  - 운영자의 프로덕션 DB 접속(로그인·조회·수정)이 필수 5항목으로 자동 기록되고, 400일 동안 운영자도 지울 수 없게 보관된다.
  - 점검 기준과 점검 기록이 저장소에 있다.
  - 회원 데이터의 처리(Vercel 함수)와 보관(DB)이 서울에서 일어난다.
  - #139 의 원칙(세션에 프로덕션 접속 정보 없음, 마이그레이션은 프로덕션 빌드가, 통계는 집계 주소로)이 그대로다.
- 비목표
  - 앱(서버 코드)의 GCP 이전, 자기 도메인.
  - 회원(이용자) 접속기록 3개월(통신비밀보호법) — §9.
  - 앱 DB 역할 분리(최소 권한), 문의 기능(#144), 처리방침 본문(#142).
- 반목표 (이렇게 되면 실패)
  - 운영자가 Admin Activity 에도 pgAudit 에도 남지 않고 프로덕션 데이터에 닿는 길이 남는다(Neon 프로젝트를 지우지 않음, 저장해 둔 비밀번호 사용자 비밀번호로 접속 등). Admin Activity 에만 남는 길은 점검 기준에 있어야 한다.
  - 앱 쿼리까지 pgAudit 로 남아 로그에 회원 내용(SQL 리터럴)이 쌓이거나 비용이 커진다.
  - 접속기록 버킷을 운영자가 지우거나 보관 기간을 줄일 수 있다.
  - 세션이나 프리뷰 빌드가 Cloud SQL 접속 정보·권한을 얻는다.
  - 공개 저장소에 프로덕션 인스턴스 이름·IP·접속 정보·서비스 계정 키가 들어간다.
  - 이전 중 회원 데이터가 사라지거나 두 DB 에 갈라져 쓰인다.
  - Terraform 상태 파일이나 저장소에 비밀 값(비밀번호, 서비스 계정 키)이 들어간다. `*.tfvars` 가 커밋된다.
  - CI 나 세션이 GCP 에 쓰기 권한을 얻는다.
  - 읽기 전용 신원이 Data Access 로그(pgAudit 문장)나 DB 데이터를 읽을 수 있다.

- 남는 것 (받아들임, 처리방침에 "막는다"고 적지 않음)
  - 소유자 조작(내보내기·복제·복원·비밀번호 재설정·서비스 계정 가장·로그 설정 변경)으로 데이터에 닿는 것. "누구의 정보를"은 남지 않고 Admin Activity 와 점검으로 다룬다.
  - 이전 때 Neon 쪽 덤프(기록 수단 없음, 한 번).
  - 소유자가 lien 을 풀고 프로젝트째 지워 기록을 없애는 것. Admin Activity 와 점검으로 다룬다(지운 뒤에는 그 기록도 함께 사라질 수 있어, 점검 주기 사이의 일은 남지 않을 수 있다).
  - 세션이 쓴 앱 코드를 통한 의도적 우회(#139 와 같음, 리뷰로 다룬다).

## 7. 처리방침(#142)에 넘길 것

- 보관 위치: Google Cloud 서울(`asia-northeast3`). 처리: Vercel 함수 서울(`icn1`). 둘 다 위탁(국외 이전 여부 판정은 #142·#147 에서 — Vercel 로그 저장 위치는 확인 필요).
- 백업 보존 기간(Cloud SQL 자동 백업·시점 복원 설정값).
- 안전성 확보조치: 접속기록 400일 보관·잠금, 점검 주기. 표현은 "운영자의 DB 접속을 기록하고 정기적으로 점검한다"("기록 없이는 접속할 수 없다"가 아님).

## 8. 사용자 결정 (2026-12-02, 모두 제안대로 — §2)

1. **인스턴스 크기**: 가장 작은 공유 코어(크레딧 안, SLA 없음, 연결 수 적음) vs 전용 1코어(매달 수십 달러). 제안: 공유 코어로 시작.
2. **되돌리기 창 길이와 Neon 보관 기간**: 제안: 전환 뒤 24시간 안에는 Neon 으로 되돌릴 수 있게 두고, Neon 프로젝트는 1주 뒤 삭제.
3. **접속기록 점검 주기**: 제안: 매월 1회 + 운영자가 DB 에 들어간 달에는 그 직후.
4. **처리한 정보주체 정보가 문장만으로 부족할 때**: 운영자 조회를 Studio 에서 리터럴로 쓰도록 안내하는 것으로 충분한지, 아니면 `pgaudit.log_parameter` 를 켤지(켜면 값이 로그에 남는다 — 이메일 등). 제안: 끄고, 리터럴 안내.
5. **쓰기 멈춤 시간대**: 회원이 적은 시간(예: 평일 새벽) 몇 분.

## 9. 나중에 할 것 (이 설계 밖)

- 회원(이용자) 접속기록 3개월 보관(통신비밀보호법, 안내서 Q&A 7-2). Vercel 로그 보관 기간으로 되는지 확인. #164.
- 앱(서버 코드) GCP 이전과 자기 도메인. #165.
- 앱 DB 역할 분리(런타임 역할은 DML 만, 마이그레이션 역할 따로).
- Terraform CI 적용(GitHub OIDC + `main`·Environment 승인) — 함께 일하는 사람이 생기거나 앱을 GCP 로 옮길 때(#165).
- #147 의 나머지(위탁·국외 이전 판정, Claude 조회 처리)는 #142 와 함께.

## 10. 빌더에게 맡기는 것

- Cloud SQL 의 PostgreSQL 18 지원 여부와 버전 선택, 덤프·복원 방법.
- 커넥터 + Vercel OIDC 가 Next 16·Vercel 함수·빌드 단계에서 동작하는지, 안 되면 대안 순서대로.
- pgAudit·`log_connections`·Cloud Audit Logs 가 실제로 남기는 칸을 시험 인스턴스나 이전 직후 로그로 확인하고, §5.6 표를 실제 칸 이름으로 고친다.
- 풀 크기와 공유 코어 최대 연결 수.
- 코드 PR 과 전환의 순서("옛 코드와 새 DB" 판정 포함).
- 세션 로컬 Postgres 설치 방법(설정 스크립트)과 `db-target.ts` 판정 방식.
- Cloud SQL 커넥터에 Vercel OIDC 외부 계정 자격을 넘기는 방법(`google-auth-library` 의 `ExternalAccountClient` 등).
- Terraform 모듈 구성, provider 버전 고정, `_Default` 의 Data Access 제외 필터 여부.
- 원격 MCP 의 실제 도구 목록과 읽기 전용 표시, 거부 정책 속성 이름, 사용자 지정 커넥터가 클라우드 세션에 뜨는지.
