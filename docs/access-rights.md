# 프로덕션 개인정보처리시스템 접근 권한 기록

「개인정보의 안전성 확보조치 기준」(개인정보보호위원회고시) 제5조③: 접근 권한의 부여·변경·말소 내역을 기록하고 최소 3년간 보관한다. 이 파일과 그 git 기록이 보관 수단이다(지우거나 고쳐 쓰지 않고 줄을 더한다). 설계: `docs/superpowers/specs/2026-12-01-operator-access-design.md` §5.10.

- 대상: GCP 프로젝트(서울 Cloud SQL — 2026-12-04 부터 프로덕션 DB, 백업, 접속기록 버킷, 회원 접속기록 버킷(Cloud Storage, #164)), Vercel Production 환경 변수, 앱 통계 주소(`GET /api/internal/stats`).
- **접속 정보·비밀번호·열쇠 값·프로덕션 호스트 이름은 적지 않는다.** 저장소가 공개다.
- 프로덕션 회원 데이터와 그것을 다루는 프로덕션 시스템(DB·백업·로그·접속기록, Vercel Production 환경 변수·배포, 통계 주소)에 닿는 권한을 주거나 바꾸거나 거두는 일(그 접속 정보·열쇠, 역할·비밀번호, 그것을 읽거나 바꾸는 계정·커넥터 도구, 세션이 그곳에 닿는 네트워크, 통합 설정)을 하거나 안내하면 같은 PR 이나 바로 뒤의 docs PR 로 "변경 내역"에 한 줄을 더하고 "지금 권한"을 고친다. 회원 데이터에 닿지 않는 변경(문서 사이트를 잠시 여는 허용 호스트, 법령 조회 같은 커넥터, 코드만 있는 GitHub 저장소 설정)은 적지 않는다. 근거: 제5조①~③ 의 기록 대상은 "개인정보처리시스템에 대한 접근 권한"이고, 제2조제1호는 그것을 "데이터베이스시스템 등 개인정보를 처리할 수 있도록 체계적으로 구성한 시스템"으로 정한다(2026-12-03 회고에서 범위를 좁힘. 그 전 줄은 그대로 둔다). 사용자가 혼자 바꾼 것은 다음 세션이 사용자에게 듣고 적는다.

## 지금 권한

2026-12-04 기준(전환 뒤, Neon 삭제 뒤).

| 주체 | 대상 | 권한 | 근거 |
|---|---|---|---|
| 운영자(앱 주인) | Vercel 프로젝트 | 관리(환경 변수는 모두 Sensitive 라 대시보드·CLI 에서도 값이 읽히지 않음) | 배포 설정 |
| 운영자 | 통계 주소 | 통계만(열쇠) | 앱 개선 |
| Claude 세션 | 세션 컨테이너 안 로컬 Postgres(개발 DB) | 소유자(세션 `DATABASE_URL`, 127.0.0.1) | 회원 데이터 없음 |
| Claude 세션 | Vercel | 읽기 전용(배포·빌드 로그·런타임 로그·오류, 환경 변수 목록. Sensitive 값은 안 읽힘). 쓰기/삭제 도구 묶음 차단 | 배포 확인. 설계 §5.3 |
| Claude 세션 | 통계 주소 | 통계만(클라우드 환경 네트워크 시크릿) | 앱 개선 |
| 앱 서버(Vercel Production) | Cloud SQL | 앱 서비스 계정(IAM DB 사용자, DB·스키마 소유자), `DB_CONNECTION=cloudsql` | 앱 동작. Neon 통합 변수는 2026-12-04 연결 해제로 없어짐 |
| Vercel Production 빌드 | Cloud SQL | 같은 앱 서비스 계정으로 마이그레이션 적용 | 설계 §5.4. 머지 전 운영자 승인(`human-approval` 버튼, #203) |
| Vercel Preview 빌드 | Cloud SQL | 없음(Workload Identity 는 Production 토큰만 받음) | 설계 §5.7 |
| 운영자 | GCP 프로젝트 | 소유자(Owner). 앱 서비스 계정 토큰 발급(Token Creator)은 없음 — 거부 확인 | 자원 관리(Cloud Shell 에서 Terraform 적용) |
| 운영자 | Cloud SQL `trip_planner`(2026-12-04 부터 회원 데이터) | IAM DB 사용자, 앱 역할 멤버(복원 때 `SET ROLE`), `pgaudit.log = all`(스스로 끌 수 없음 — 거부 확인). `cloudsqlsuperuser` 아님 | #146 전환(복원) |
| (없음) | Cloud SQL 기본 사용자 `postgres` | 비밀번호를 무작위로 두 번 재설정해 아무도 모름 | 초기 설정에만 썼다 |
| 앱 서비스 계정 | Cloud SQL | `cloudsql.client`·`cloudsql.instanceUser`, DB·`public`·`drizzle` 스키마와 모든 테이블 소유자. Vercel Production OIDC(이 Vercel 프로젝트의 Production 토큰만)로만 가장 | 앱 동작. Vercel Production 변수 설정(2026-12-04) |
| 세션용 읽기 전용 Google 계정 | GCP 프로젝트 | Cloud SQL 보기, 로그 설정 보기(사용자 정의 역할), `_Required` 로그 보기, 결제 보기, 읽기 도구 이름 허용 목록 조건의 `mcp.toolUser`. 접속기록 버킷·`default-seoul`(#197)·`_Default`·회원 접속기록 버킷(#164) 은 못 읽음 | 설계 §5.11. claude.ai 커넥터 `GCP SQL`·`GCP Logging` 으로 연결(#174) |
| Claude 세션 | GCP 프로젝트 | 위 읽기 전용 계정의 커넥터 도구만(쓰기·SQL 도구는 claude.ai 차단 + `.claude/settings.json` deny) | 설정·Admin Activity 확인 |
| 앱 서비스 계정 | 회원 접속기록 버킷(Cloud Storage, #164 — 2026-12-14 적용. 쓰기는 처리방침 2026-12-23 판 시행일부터) | 이 버킷에만 `roles/storage.objectCreator`(파일 만들기만. 보기·지우기·덮어쓰기 없음). 프로젝트 단위 권한은 더하지 않음. 버킷 IAM 정책의 주 구성원은 이 계정과 `projectOwner` 둘뿐 | 처리방침 시행일부터 회원 접속·탈퇴 기록(설계 `docs/superpowers/specs/2026-12-04-member-access-log-design.md` §5.5) |
| 운영자 | 회원 접속기록 버킷(#164 — 2026-12-14 적용) | 프로젝트 소유자(`projectOwner`)로만 읽기: 버킷 IAM 정책이 authoritative 라 `projectOwner` 에 `storage.legacyBucketOwner`·`legacyObjectOwner` 만 두고, Google 이 새 버킷에 붙이는 프로젝트 뷰어·편집자 읽기(편의 값)는 지운다 — 프로젝트 Viewer·Editor 는 이 버킷을 못 읽음. 읽으면 Storage DATA_READ 감사 줄이 접속기록 버킷(400일 잠금)에 남음. 93일 보존 정책으로 지우지 못함 | 수사 요청·회원 요구 대응(`docs/runbooks/member-access-requests.md`) |
| 시험 서비스 계정 `trip-planner-staging`(#292 — 2026-12-21 적용) | Cloud SQL(프로덕션과 같은 인스턴스) | `cloudsql.client`·`cloudsql.instanceUser`, IAM DB 사용자. `trip_planner_staging` DB·`public` 스키마 소유자(회원 데이터 없음), `trip_planner` 에는 CONNECT 없음(확인: `has_database_privilege` = `f`). 연결 5개·`statement_timeout` 15초. Vercel `staging` 환경 OIDC 의 Workload Identity provider `vercel-staging` 으로만 가장 | 시험 서버(설계 `docs/superpowers/specs/2026-12-18-staging-server-design.md`) |
| (모든 DB 역할, PUBLIC) | Cloud SQL `trip_planner`·`trip_planner_staging`(2026-12-21 부터) | CONNECT 없음. `trip_planner` 에 붙는 것은 소유자(앱 역할), 명시 GRANT 받은 운영자·`cloudsqlsuperuser` 뿐 | 시험 사용자가 프로덕션 DB 에 붙지 못하게(#292) |
| GitHub Actions `terraform` 워크플로의 신원 넷 `terraform-{vercel,staging}-{plan,apply}`(#300 — 2026-12-22 적용) | GCP DB 프로젝트·보관함·지도 프로젝트·상태 버킷 | 자기 루트의 설정 읽기, 자기 루트의 비밀만 읽기(프로덕션 쪽 11개, 시험 쪽 6개 — 그중 4개는 프로덕션과 같은 값), 자기 루트의 상태·값 파일(상태 쓰기는 apply 만), 지도 키 읽기(apply 는 고치기도). DB 로그인·로그·접속기록·IAM 쓰기 없음. 키 없음: 이 저장소의 그 워크플로가 정해진 브랜치(`main`/`dev`)와 GitHub Environment 로 돌 때만, **운영자가 실행마다 승인한 뒤** 짧게 빌린다 | 코드로 바꾼 설정을 승인 두 번으로 적용(설계 `docs/superpowers/specs/2026-12-22-terraform-actions-design.md`) |
| 같은 신원 넷(Vercel OIDC 정책 넷) | 이 Vercel 프로젝트만 | plan 둘은 읽기만. 프로덕션 apply 는 프로젝트 설정·환경 변수(프로덕션과 그 밖) 쓰기, 시험 apply 는 프로덕션이 아닌 환경 변수 쓰기만. 토큰 수명 10분 | 위와 같음 |
| 운영자 | GitHub Environment 넷·저장소 변수 `TERRAFORM_ACTIONS` | 유일한 승인자(관리자 우회 꺼짐). 변수를 지우면 워크플로가 멈춘다. Claude 세션은 승인·스위치를 건드리지 않는다 | 위와 같음 |

## 변경 내역

날짜 · 무엇을 · 왜 · 누가

- 2026-12-01 · Neon 개발 브랜치 `dev` 생성(구조만 복사, 부모 기록 없음) · 세션이 회원 데이터 없는 DB 를 쓰게(#139) · 사용자
- 2026-12-01 · `dev` 의 `neondb_owner` 비밀번호 재설정(브랜치를 만들면 프로덕션 비밀번호가 복사됨) · 세션 접속 정보로 프로덕션에 붙지 못하게(#139) · 사용자
- 2026-12-01 · 클라우드 환경 `DATABASE_URL` 을 프로덕션에서 `dev` 로 바꿈 · 세션의 상시 프로덕션 접근 제거(#139) · 사용자
- 2026-12-01 · 클라우드 환경에 `PROD_DATABASE_URL` 추가(1차 설계) · 통계용 프로덕션 조회 · 사용자
- 2026-12-02 · 클라우드 환경에서 `PROD_DATABASE_URL` 삭제(3차 설계) · 세션에 프로덕션 접속 정보를 두지 않음(#139) · 사용자. 새 세션에서 없음을 확인(#139 구현 세션)
- 2026-12-02 · 점검: GitHub Actions secrets·variables(저장소·Environment) 없음, Codex 환경 없음·개인 보관함 비어 있음, Vercel "Build Logs and Source Protection" 켜짐 · 세션이 닿지 못하는 곳에 프로덕션 열쇠가 없는지(설계 §5.9) · 사용자 확인
- 2026-12-02 · 점검: 사용자의 다른 Claude 클라우드 환경 11개에 프로덕션 접속 정보로 보이는 변수 없음(변수 이름으로 확인) · 설계 §5.9 · #139 구현 세션
- 2026-12-02 · Trip-Planner 클라우드 환경 허용 호스트에서 dev 가 아닌 옛 Neon 엔드포인트 제거 · 세션이 프로덕션 DB 호스트로 나갈 길을 닫음 · 세션 제안, 사용자 승인
- 2026-12-02 · Vercel 의 Neon 통합 연결 환경을 Production 만으로(Preview 해제) · 프리뷰 빌드가 프로덕션 접속 정보를 받지 않게(설계 §5.7) · 사용자. 세션이 통합 변수 18개의 대상이 Production 뿐인 것 확인(#148 이후)
- 2026-12-02 · claude.ai Neon 커넥터 연결 해제 · 세션이 프로덕션 데이터를 조회할 도구 제거(설계 §5.3 변경) · 사용자
- 2026-12-02 · claude.ai Vercel 커넥터: 쓰기/삭제 도구 묶음 차단, 읽기 전용 항상 허용 · 배포·설정·환경 변수 변경 도구 제거(설계 §5.3 변경) · 사용자. 세션에서 쓰기 도구가 사라지고 읽기 도구가 동작하는 것 확인
- 2026-12-02 · Vercel Production 에 `STATS_API_KEY`(Sensitive) 추가, 클라우드 환경에 통계 주소 호스트용 네트워크 시크릿(`x-stats-key`) 추가 · 통계 주소 열쇠(설계 §5.2) · 사용자. 세션이 열쇠로 200, 사용자가 열쇠 없이 404 확인
- 2026-12-02 · Vercel Storage 의 Neon DB 를 "Production environment only" 로 · 접속 정보를 Production 에만, 대시보드·CLI 에서도 읽히지 않게 · 사용자
- 2026-12-02 · 프로덕션 DB 비밀번호 교체(Vercel Storage "Rotate Secrets") 뒤 프로덕션 재배포 · 옛 비밀번호 사본(세션 환경·다른 곳)을 무효로(설계 §5.8) · 사용자. 세션이 새 배포 READY, 빌드의 마이그레이션 연결, 통계 주소 200, 런타임 오류 없음 확인. 화면에 2026-12-01 21:11 교체 이력이 하나 더 있었다(사용자는 누른 기억 없음)
- 2026-12-02 · claude.ai Neon 커넥터를 "모든 프로젝트, 읽기 전용"으로 다시 연결하고, 이 저장소 `.claude/settings.json` 에 `mcp__Neon` deny 추가 · 사용자의 다른 프로젝트(2개)가 Neon 커넥터를 씀. 한 프로젝트로 좁히는 범위 설정은 하나만 고를 수 있어 쓰지 못함 · 사용자(연결), #150(deny)
- 2026-12-02 · Trip-Planner 클라우드 환경 허용 호스트에 `www.rfc-editor.org`·`cheatsheetseries.owasp.org`·`www.law.go.kr` 를 잠시 추가했다가 같은 날 제거 · #149 설계 근거(RFC·OWASP·개인정보 보호법) 원문 확인 · 사용자 요청, 세션이 추가·제거(승인 카드). 제거 뒤 허용 목록이 추가 전과 같음 확인
- 2026-12-02 · Trip-Planner 클라우드 환경 허용 호스트에 `www.pipc.go.kr`·`pipc.go.kr`·`www.law.go.kr`·`business.cch.com` 를 잠시 추가했다가 같은 날 제거, 이어서 `pipc.go.kr` 를 다시 잠시 추가했다가 제거 · #146 설계 근거(안전성 확보조치 기준 안내서) 원문 확인. 개인정보보호위원회·법령 사이트는 세션 접속을 막아 2024.10 판은 `business.cch.com` 사본으로, 2026.11 판은 사용자가 받아 첨부 · 사용자 요청, 세션이 추가·제거(승인 카드). 제거 뒤 허용 목록이 추가 전과 같음 확인
- 2026-12-02 · Trip-Planner 클라우드 환경 허용 호스트에 `cloud.google.com`·`docs.cloud.google.com` 를 잠시 추가했다가 같은 날 제거 · #146 비용 관문(Cloud SQL 가격, PostgreSQL 18 지원, Cloud Logging 보관 요금) 공식 문서 확인 · 세션 제안, 사용자 승인(승인 카드). 제거 뒤 허용 목록이 추가 전과 같음 확인
- 2026-12-02 · Trip-Planner 클라우드 환경: 설정 스크립트에 로컬 Postgres 16 준비(클러스터·`trip_planner` DB·로컬 비밀번호) 추가, `DATABASE_URL` 을 Neon `dev` 에서 `127.0.0.1` 로컬 DB 로 교체 · 세션 개발 DB 를 컨테이너 안으로(#146 Task 4). 세션이 Neon 개발 브랜치에도 붙지 않게 · 세션 제안, 사용자 승인(승인 카드)
- 2026-12-03 · Trip-Planner 클라우드 환경: 허용 호스트에 `releases.hashicorp.com`·`registry.terraform.io` 추가, 설정 스크립트에 Terraform CLI 1.17.3 설치(SHA256 확인) 추가 · `infra/` Terraform 의 `fmt`·`validate`(#146 Task 6). 세션에는 GCP 자격이 없어 적용은 못 한다 · 세션 제안, 사용자 승인(승인 카드)
- 2026-12-03 · Trip-Planner 클라우드 환경 허용 호스트에 `docs.github.com`·`github.blog` 를 잠시 추가했다가 같은 날 제거 · GitHub `pull_request_target` 기본 차단과 Actions 정책 공식 문서 확인(#168 `human-gate` startup_failure) · 사용자 요청, 세션이 추가·제거(승인 카드)
- 2026-12-03 · 저장소 Settings → Actions → Policies 에 이벤트 정책 추가: 대상 `.github/workflows/human-gate.yml`, `pull_request_target` 허용 · GitHub 이 2026-12-02 부터 공개 저장소의 `pull_request_target` 을 기본으로 막아 위험 경로 게이트가 돌지 않았다 · 사용자. 세션이 이후 `human-gate` 통과(#168)로 확인
- 2026-12-03 · GCP 프로젝트 생성·결제 계정(후불, Google Developer Program 크레딧) 연결, Terraform 상태 버킷(서울, 버전 관리), 세션용 읽기 전용 Google 계정(2단계 인증, GCP 프로젝트·결제 없음) 생성 · #146 Task 3 준비 · 사용자, 세션 안내
- 2026-12-03 · `infra/` 첫 적용(#168, 고침 #171·#172): Cloud SQL 인스턴스, IAM DB 사용자(운영자·앱 서비스 계정), 앱 서비스 계정 역할, Vercel Production Workload Identity, 읽기 전용 계정 역할·결제 보기, Data Access 감사 로그(cloudsql·iam), 접속기록 버킷·싱크, lien, 예산 · #146 · 사용자(Cloud Shell), 세션이 plan 요약 검토
- 2026-12-03 · Cloud SQL 초기 설정: `postgres` 비밀번호 무작위 재설정 → DB·`public` 소유자를 앱 역할로, 운영자에 앱 역할 멤버십, 운영자 `pgaudit.log = all` → `postgres` 비밀번호 다시 무작위 재설정 · `infra/README.md` · 사용자(Cloud SQL Studio), 세션 안내. 운영자의 `RESET pgaudit.log` 거부, `SHOW pgaudit.log` = `all` 확인
- 2026-12-03 · 접속기록 버킷 잠금(400일, 되돌릴 수 없음) · 기록이 들어오는 것과 `cloudsqladmin` 잡음이 빠진 것을 확인한 뒤 · 사용자, 세션 안내
- 2026-12-03 · Trip-Planner 클라우드 환경 허용 호스트에 `docs.cloud.google.com`·`cloud.google.com` 를 잠시 추가했다가 같은 날 제거, 이어서 `docs.cloud.google.com` 을 다시 잠시 추가했다가 제거 · #146 Task 7 원격 MCP·IAM·프로젝트 조직 이전 공식 문서 확인 · 세션 제안, 사용자 승인(승인 카드)
- 2026-12-03 · (이 PR, 운영자 적용 전) 읽기 전용 계정에 `roles/mcp.toolUser` 를 읽기 도구 이름 허용 목록 조건으로 추가, 거부 정책 변수 제거, 인스턴스 `data_api_access` 명시, `.claude/settings.json` 에 `GCP SQL` 쓰기 도구 deny · 세션용 GCP 커넥터(설계 §5.11, 거부 정책은 조직 없이 불가) · 세션 작성, 적용은 운영자
- 2026-12-03 · `infra/` 적용(#174): 읽기 전용 계정에 `roles/mcp.toolUser`(읽기 도구 이름 허용 목록 조건), 인스턴스 `data_api_access` 명시 · #146 Task 7 · 사용자(Cloud Shell). 세션이 커넥터로 Admin Activity 의 `SetIamPolicy`(조건 포함)를 확인
- 2026-12-03 · DB 프로젝트에 Google Auth Platform 동의 화면(외부·테스트, 테스트 사용자 = 읽기 전용 계정)과 OAuth 웹 클라이언트(AI 에이전트용 표시) 생성, claude.ai 사용자 지정 커넥터 `GCP SQL`·`GCP Logging` 을 읽기 전용 계정으로 연결, claude.ai 에서 `GCP SQL` 쓰기·SQL 도구 차단 · 세션용 읽기 전용 커넥터(설계 §5.11) · 사용자, 세션 안내·확인
- 2026-12-03 · Trip-Planner 클라우드 환경 허용 호스트에 `docs.cloud.google.com`·`support.google.com` 를 잠시 추가했다가 같은 날 제거 · OAuth 클라이언트 'AI 에이전트용' 설정 공식 도움말 확인 · 사용자 요청, 세션이 추가·제거(승인 카드)
- 2026-12-03 · Trip-Planner 클라우드 환경 허용 호스트에 `docs.cloud.google.com` 을 잠시 추가했다가 같은 날 제거 · #146 시점 복원(PITR) 트랜잭션 로그 저장 위치 공식 문서 확인 · 사용자 요청, 세션이 추가·제거(승인 카드)
- 2026-12-04 · Neon `main` DB 를 읽기 전용으로(`ALTER DATABASE … SET default_transaction_read_only = on`), 멈춤 전 연결 끊기(0개, `neon_auth` 내부 연결 1개는 옮길 테이블에 쓰기 권한 없음 확인) · #146 전환 쓰기 멈춤 · 사용자(Cloud Shell), 세션 안내
- 2026-12-04 · 운영자가 Cloud SQL 에 Auth Proxy(IAM)로 접속해 `SET ROLE` 로 복원(14개 테이블, 행 수 Neon 과 같음), 주문형 백업 1개(서울) · #146 전환. 접속·문장은 접속기록 버킷에 운영자로 남음(`docs/access-log-review.md` 점검 기록) · 사용자, 세션 안내
- 2026-12-04 · Vercel Production 에 `DB_CONNECTION`·`CLOUD_SQL_INSTANCE`·`CLOUD_SQL_DATABASE`·`CLOUD_SQL_IAM_USER`·`GCP_WIF_AUDIENCE`·`GCP_SERVICE_ACCOUNT_EMAIL`(모두 Sensitive, Production 만) 추가, 재배포 · 앱·마이그레이션을 Cloud SQL 로(#146). Neon 통합 변수는 되돌리기 창 동안 남김 · 사용자. 세션이 변수 이름·대상·Sensitive, 빌드의 `migrate: 적용할 것 없음`, READY, 통계 숫자 같음, 런타임 오류 없음, 운영자의 로그인·쓰기 확인
- 2026-12-04 · Vercel Storage 의 Neon DB 에서 `trip-planner` 프로젝트 연결 해제(저장소·Neon 프로젝트는 남김) · 런북 10단계, 프로덕션 접속 정보(Neon 비밀번호가 든 `DATABASE_URL` 등 19개)를 Vercel 에서 없앰. 사용자 결정으로 24시간을 기다리지 않고 전환 약 2시간 뒤에 함(데이터는 Cloud SQL 시점 복구·주문형 백업·읽기 전용 Neon 이 지킴, 되돌리기는 Neon 접속 문자열을 다시 넣어야 함) · 사용자. 세션이 Production 변수에서 19개가 사라진 것, 해제 뒤 재배포(`dpl_9HzAt7…`)의 `migrate: 적용할 것 없음`·READY·통계 숫자 같음·런타임 오류 없음 확인
- 2026-12-04 · Vercel Storage 에서 Neon DB 삭제 = Neon 프로젝트(`main`·`dev` 브랜치, Neon 쪽 백업 포함) 삭제. Neon 은 지운 프로젝트를 7일 복구용으로 보관한다(검색 요약, 원문 미확인 — 12/11 뒤 완전 삭제). Vercel 의 Neon 통합 설치는 그 복구 조건이고 같은 통합에 사용자의 다른 프로젝트 DB 2개가 있어 남김. Neon 커넥터와 `.claude/settings.json` 의 Neon deny 는 다른 프로젝트용으로 그대로 · #146 Task 9. 회원 데이터의 싱가포르 사본을 없앰. 사용자 결정으로 계획(1주 뒤)보다 일찍, 전환 당일에 함(데이터 사본은 Cloud SQL 자동·주문형 백업) · 사용자. 세션 안내
- 2026-12-04 · `.claude/settings.json` deny 에 Vercel 런타임 로그·런타임 오류·관측 조회·프로젝트 추적·Web Analytics 도구와 `vercel logs` 추가, 배포 확인 문장(CLAUDE.md·migrations 규칙·status)을 '런타임 오류는 운영자가 보고 건수만 알려 준다' 로 · 처리방침(#142): 세션이 읽은 요청 주소·브라우저 정보가 Anthropic(미국)으로 넘어가 국외 제공이 될 수 있어 세션의 프로덕션 런타임 로그 접근을 거둠. claude.ai 커넥터 설정에서 같은 도구를 끄는 것은 사용자에게 권함 · 사용자 결정, 세션 작성
- 2026-12-04 · Vercel Production 에 `CRON_SECRET`(Sensitive, Production 만) 추가 · #194 만료 세션 정리 주소(`/api/internal/purge`)의 열쇠. 이 열쇠를 가진 쪽은 프로덕션 회원 세션 중 끝난 것을 지우고 IP·브라우저 정보를 비울 수 있다(지운 개수만 돌려받음). Vercel Cron 만 쓰고, 세션은 값을 받지 않고 그 주소를 부르지 않는다 · 사용자. 세션이 변수 이름·대상·Sensitive 확인
- 2026-12-04 · (이 PR, 운영자 적용 전 — 적용일은 운영자가 적용한 뒤 새 줄로 채운다) 회원 접속기록 버킷(Cloud Storage, 서울, `<프로젝트 ID>-member-access`) 생성(보존 93일·잠그지 않음, 93일 자동 삭제, 소프트 삭제·버전 관리 끔, 공개 접근 차단), 버킷 IAM 정책을 authoritative 로 정함: 앱 서비스 계정에 `roles/storage.objectCreator`, `projectOwner` 에 `storage.legacyBucketOwner`·`legacyObjectOwner` 만(Google 편의 값의 `projectEditor`·`projectViewer` 읽기를 지워 프로젝트 Viewer·Editor 는 못 읽음, 읽기는 운영자 = 프로젝트 소유자만), Cloud Storage Data Access 감사 로그 DATA_READ 켬, `access-log` 싱크 필터에 이 버킷의 읽기 추가, Vercel Production 에 버킷 이름 `MEMBER_ACCESS_BUCKET` 추가(비밀 아님). 세션 읽기 전용 계정은 권한 없음 · #164 회원 접속기록 3개월 보관(통신비밀보호법 대비, 설계 §5.5). 운영자의 읽기를 접속기록 버킷에 남기려고(고시 제8조) · 세션 작성(`infra/member-access.tf`·`project.tf`·`logging.tf`), 적용은 운영자(Cloud Shell, `infra/README.md` '회원 접속기록 버킷')
- 2026-12-10 · Projects 스레드에서 이슈 진행 시작(#230 결정 전, 앱이 프로젝트로 옮기기를 권하는 문구를 보고). 스레드는 `.claude/settings.json` 을 읽지 않아 그 deny 가 빠졌다: 스레드에서 Vercel 런타임 로그·관측 도구(요청 주소·브라우저 정보)와 Neon 커넥터(다른 프로젝트용)가 막히지 않은 채 열렸다. `GCP SQL` 쓰기·SQL 도구는 claude.ai 차단이라 그대로 막힘. 따로 바꾼 설정은 없음(환경은 기존 Trip-Planner 환경, 프로젝트 지시문만 작성). 그 도구가 실제로 불렸는지는 확인하지 못함(세션이 스레드 기록을 읽을 수 없음). 배포 뒤 오류 건수는 운영자가 직접 알려 줌(#244 등) · 사용자, 2026-12-11 회고에서 사용자에게 듣고 기록. `CLAUDE.md` '프로덕션 접근' 에 스레드에서도 부르지 않는다는 지시를 더함. 스레드를 막는 장치(claude.ai 커넥터에서 도구 끄기 등)는 #186 변호사 답까지 두지 않음(사용자 결정 2026-12-11, #230)
- 2026-12-11 · Projects 스레드로 이슈를 진행하던 것을 그만둠. 스레드에서 deny 없이 열리던 Vercel 런타임 로그·관측 도구와 Neon 커넥터(다른 프로젝트용)에 닿는 길이 닫힘(일반 세션에는 `.claude/settings.json` deny 가 걸림). claude.ai 커넥터 설정은 바꾸지 않음. 2026-12-10 줄의 '#186 변호사 답까지' 조건은 같은 날 변호사 질문을 하지 않기로 해(#186) 없어짐 · Projects 가 공개 베타라 공식 출시 뒤 다시 보기로(사용자 결정 2026-12-11, #230) · 사용자 결정, 세션 기록
- 2026-12-11 · (이 PR, 운영자 설정 전 — 넣은 날은 운영자가 넣은 뒤 새 줄로 채운다) 앱 안 문의(#144): Vercel Production 에 `OPERATOR_EMAIL`(Sensitive, Production 만)을 넣으면 그 Google 계정으로 로그인한 사람이 `/operator` 에서 모든 회원의 앱 안 문의(내용, 보낸 사람 이름, 고른 여행 이름)를 읽고 답을 쓴다. 여행 내용·이메일은 보이지 않는다. 세션은 이 화면에 닿지 않는다(운영자 계정으로 로그인하지 않음) · 회원 문의를 앱 안에서 받고 답하려고(사용자 결정 2026-12-11: 양식+답 보기, 운영자 화면) · 세션 작성, 설정은 운영자
- 2026-12-11 · Vercel Production 에 `OPERATOR_EMAIL`(Sensitive, Production 만) 추가(한국 시간 23:58 무렵), 재배포 · #144 앱 안 문의의 운영자 화면(`/operator`): 그 Google 계정으로 로그인하면 모든 회원의 앱 안 문의(내용, 보낸 사람 이름, 고른 여행 이름)를 읽고 답한다. 운영자 전용 새 Google 계정을 씀. 세션은 이 계정으로 로그인하지 않는다 · 사용자. 운영자가 새 계정으로 운영자 화면이 열리는 것을 확인함(세션은 값을 보지 않음)
- 2026-12-14 · 회원 접속기록 버킷 적용(2026-12-04 줄의 내용 그대로: 버킷·버킷 IAM 정책·Cloud Storage DATA_READ 감사·Storage API·`access-log` 싱크 필터, plan 요약 `4 added, 1 changed, 0 destroyed`), Vercel Production 에 `MEMBER_ACCESS_BUCKET`(Sensitive, Production 만) 추가(재배포는 처리방침 새 판 PR 머지 배포로) · #164 회원 접속기록 3개월 보관. 앱은 처리방침 2026-12-23 판 시행일(한국 시간 0시)부터 이 버킷에 접속·탈퇴 기록을 쓴다 · 사용자(Cloud Shell·콘솔). 세션이 plan 요약(`delete` 0) 검토, 운영자가 콘솔에서 보존 93일(잠금 아님)·수명 주기·권한 주 구성원 둘(앱 서비스 계정 객체 생성자, `projectOwner`)·감사 로그 데이터 읽기만 확인
- 2026-12-21 · `infra/` 적용(#292): `access-log` 싱크(400일 잠금) 필터에서 시험 서비스 계정과, 시험 DB 사용자의 `trip_planner_staging` 접속을 뺌(시험 사용자가 `trip_planner` 에 붙으려 한 기록은 남음). 시험 루트보다 먼저 적용(plan `1 changed`) · 콜드 스타트마다 붙는 시험 계정 기록이 운영자 접속 검토를 가리지 않게 · 사용자(Cloud Shell), 세션이 plan 요약 검토
- 2026-12-21 · 적용용 Vercel 토큰 두 개를 만들었다가 같은 날 지움: 먼저 프로젝트(`trip-planner`) 범위(팀을 읽지 못해 plan 이 멈춤), 이어 팀 범위(만료 1일). 쓰는 동안 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠 · `infra/staging/` 적용 · 사용자, 세션 안내
- 2026-12-21 · `infra/staging/` 적용(#292): 시험 서비스 계정 `trip-planner-staging` 생성, 프로젝트 역할 `cloudsql.client`·`cloudsql.instanceUser`, 같은 인스턴스에 IAM DB 사용자와 DB `trip_planner_staging`, Vercel `staging` 환경만 가장하는 Workload Identity provider `vercel-staging`, Vercel 사용자 지정 환경 `staging`(브랜치 `dev`)과 그 환경에만 변수 18개(비밀 7개 Sensitive). 회원 데이터가 든 DB 에는 닿지 않게 아래 SQL 로 막음 · 시험 서버 · 사용자(Cloud Shell), 세션이 plan 요약 검토, 세션이 Vercel 에서 변수가 `staging` 에만 있는 것 확인
- 2026-12-21 · Cloud SQL 권한(§7, `infra/README.md`): `postgres` 비밀번호 무작위 재설정 → `trip_planner` 에 운영자·`cloudsqlsuperuser` CONNECT 명시 GRANT 뒤 PUBLIC CONNECT 회수(바꾸기 전 `datacl` 은 비어 있음 = 기본값, PUBLIC 이 CONNECT·TEMP 가짐), `trip_planner_staging` 소유자·`public` 스키마 소유자를 시험 사용자로, 그 PUBLIC CONNECT 회수, 시험 사용자 연결 5개·`statement_timeout` 15초 → `postgres` 비밀번호 다시 무작위 재설정. 첫 실행에서 `trip_planner` 쪽 GRANT·REVOKE 가 소유자가 아니라 아무것도 하지 않아(Studio 는 경고를 보이지 않음) `postgres` 를 앱 역할에 잠깐 넣어 다시 했다(재설정 두 번 더) · 시험 사용자가 프로덕션 DB 에 붙지 못하게 · 사용자(Cloud SQL Studio), 세션 안내. 운영자가 확인: 시험 사용자 `trip_planner` CONNECT `f`·`trip_planner_staging` `t`, 운영자·`cloudsqlsuperuser`·앱 `trip_planner` `t`, 두 DB `datacl` 에 PUBLIC 은 `T` 만
- 2026-12-22 · 읽기용 Vercel 토큰(팀 범위, 만료 1일)을 만듦. 쓰는 동안 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠. 지운 것은 운영자 확인 뒤 새 줄로 적는다 · #299 지금 설정을 Terraform 으로 읽기(바꾼 것 없음) · 사용자(Cloud Shell), 세션 안내
- 2026-12-22 · 위 읽기용 Vercel 토큰을 지움 · #299 읽기가 끝남(바꾼 것 없음) · 사용자, 세션이 듣고 적음
- 2026-12-22 · 적용용 Vercel 토큰(팀 범위, 만료 1일)을 만들었다가 같은 날 지움. 쓰는 동안 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠 · `infra/vercel/` 적용(#299 1단계) · 사용자, 세션 안내
- 2026-12-22 · `infra/vercel/` 적용(#299 1단계): 프로덕션 연결 정보 8개(`DB_CONNECTION`, `CLOUD_SQL_*` 셋, `GCP_*` 둘, `MEMBER_ACCESS_BUCKET`, `BETTER_AUTH_URL`)를 다시 보내고, 이 8개와 공개 값 3개·Vercel 프로젝트 설정·로그인 보호·알림 모니터 둘·지도 브라우저 키를 Terraform 이 관리한다(상태는 운영자만 읽는 버킷). 새로 생긴 신원·역할은 없고, 여섯은 적용 전에 `infra/` 출력과 같은 것을 확인했다. 비밀 11개는 그대로 Vercel 에만 있다 · 프로덕션 설정을 코드로 관리 · 사용자(Cloud Shell, Vercel Redeploy), 세션이 plan 요약·배포 확인
- 2026-12-22 · (이 PR, 운영자 적용 전 — 적용한 날은 적용 뒤 새 줄로 채운다) DB 프로젝트에 Secret Manager API 와 보관함 `vercel-production-*` 11개(서울)를 만들고 프로덕션 비밀(`BETTER_AUTH_SECRET`·`CRON_SECRET`·`STATS_API_KEY`·`GOOGLE_CLIENT_*` 둘·`GOOGLE_MAPS_SERVER_KEY`·`KAKAO_REST_API_KEY`·`NAVER_SEARCH_*` 둘·`DATA_GO_KR_SERVICE_KEY`·`OPERATOR_EMAIL`)의 원본을 둔다. 운영자(프로젝트 소유자)가 읽고 쓴다. 새로 주는 역할은 없고 앱·시험·세션 계정은 값을 읽지 못한다. 옮길 때 앞의 셋을 새 값으로 바꾸고 `GOOGLE_CLIENT_SECRET` 은 두 번째 비밀로 바꾼다 · #299 2단계, 비밀의 원본을 한곳에 두고 코드로 바꾸려고 · 세션 작성, 적용은 운영자
- 2026-12-22 · 바로 위 줄을 적용함: Secret Manager API 와 보관함 11개를 만들고 값을 넣었다(모두 1번 판). 값을 넣기 전에 프로젝트의 소유자가 운영자 한 사람이고 Secret Manager 역할을 받은 계정이 없는 것을 확인했다 · #299 2단계 · 사용자(Cloud Shell), 세션이 plan 요약 확인
- 2026-12-22 · 적용용 Vercel 토큰(팀 범위, 만료 1일)을 만들었다가 같은 날 지움. 쓰는 동안 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠 · `infra/vercel/` 적용(#299 2단계) · 사용자, 세션 안내
- 2026-12-22 · `infra/vercel/` 적용(#299 2단계): 프로덕션 비밀 11개를 보관함에서 읽어 Vercel 에 다시 보냈다. 새 값은 `BETTER_AUTH_SECRET`(회원이 모두 로그아웃됨)·`CRON_SECRET`·`STATS_API_KEY`·`GOOGLE_CLIENT_SECRET`(두 번째 비밀), 나머지는 같은 값. 적용 뒤 plan `No changes.`, 배포 `dpl_2zqNUFf1nG7N7e2DVNfh4xYiNGZx` 에서 로그인·장소 찾기·공휴일·운영자 화면과 매시간 정리(15:17)를 확인했다 · 비밀의 원본을 한곳에 두고 코드로 바꾸려고 · 사용자(Cloud Shell, Vercel Redeploy), 세션이 plan 요약·배포 확인
- 2026-12-22 · 통계 주소 열쇠 교체: 클라우드 환경의 네트워크 시크릿(`x-stats-key`)을 새 값으로 바꿨다. 옛 열쇠는 404 로 거절되는 것을 확인했다 · 위 `STATS_API_KEY` 교체에 맞춤 · 사용자, 세션 확인
- 2026-12-22 · 앱 로그인용 Google 클라이언트의 옛 비밀을 사용 중지함(삭제는 며칠 뒤). 끈 뒤 다시 로그인되는 것을 확인했다 · 새 비밀로 바꿨으므로 · 사용자
- 2026-12-22 · Terraform 을 GitHub Actions 로 적용할 준비(`infra/`): 보관함 `vercel-staging-*` 둘(시험 서버 비밀)을 만들고 Secret Manager 읽기 감사(`DATA_READ`, 30일)를 켰다. 상태 버킷에 값 파일(비밀 아님) 둘과 plan 파일 1일 삭제 규칙을 두었다 · #300 처음 설정 1~4 · 사용자(Cloud Shell), 세션이 plan 요약 확인
- 2026-12-22 · `infra/actions/` 적용: GitHub Actions 신원 넷(GCP 서비스 계정·Workload Identity, Vercel OIDC 정책 넷)과 승인 규칙(GitHub Environment 넷)을 만들었다. 다시 plan 했을 때 바뀔 것 0, 승인자가 운영자 한 사람이고 관리자 우회가 꺼진 것을 확인했다. 프로덕션 apply 의 Vercel 정책은 프로덕션이 아닌 환경 변수 쓰기도 함께 갖는다(Vercel 이 따로 주지 않아 사용자가 허용) · #300 처음 설정 5 · 사용자(Cloud Shell), 세션이 확인
- 2026-12-22 · 위 적용에 쓴 GitHub 토큰(이 저장소만, Administration·Secrets 쓰기)과 Vercel 토큰(팀 범위)을 만들었다가 같은 날 지움. 쓰는 동안 저장소 설정과 프로덕션 환경 변수·배포를 바꿀 수 있는 열쇠 · `infra/actions/` 적용 · 사용자, 세션 안내
- 2026-12-22 · 저장소 변수 `TERRAFORM_ACTIONS` 를 켬. 프로덕션 쪽 첫 실행은 승인 ① 뒤 "바뀌는 것 없음", 시험 쪽은 시험 주소를 읽지 못해 멈춤(바뀐 것 없음) · #300 처음 설정 6·7 · 사용자, 세션이 실행 기록 확인
- 2026-12-23 · 프로덕션 배포(`main` 출시)를 여는 사람 승인에 쓸 전용 GitHub 앱 `trip-planner-human-gate`(App ID 6358442, 이 저장소만, 커밋 상태 쓰기만)와 GitHub Environment `human-approval`(승인자 운영자 한 사람)·`human-gate-app`(앱 열쇠 보관)을 만들었다. 둘 다 `dev` 의 워크플로만 쓰고 관리자 우회는 껐다. 작업 브랜치와 `dev` 라는 이름의 태그에서는 열쇠를 읽지 못하는 것을 확인했다. 앱은 회원 데이터·코드·배포에 직접 닿지 않는다 · #203 처음 설정 · 사용자(Cloud Shell·GitHub 화면), 세션이 plan 과 실행 기록 확인
- 2026-12-23 · (이 PR, 운영자 적용 전 — 적용한 날은 적용 뒤 새 줄로 채운다) `main`·`dev` 머지에 필요한 사람 승인을 `human-approved` 라벨에서 위 앱이 보낸 신호(`human-approval` 승인 버튼)로 바꾼다 · 세션이 승인 장치를 흉내 낼 수 없게(#203) · 사용자가 적용
- 2026-12-23 · 위 바꾸기를 적용함: `main`·`dev` 규칙의 필수 검사가 전용 앱(6358442)이 보낸 `human-gate/main`·`human-gate/dev` 가 됐다. 두 규칙의 다른 칸은 그대로이고 우회할 수 있는 사람은 없다. Actions 로 같은 이름의 통과 신호를 보내도 머지가 막히는 것을 확인했다. 이때부터 `human-approved` 라벨은 승인이 아니다 · #203 처음 설정 7 · 사용자(Cloud Shell), 세션이 확인
- 2026-12-23 · 위 적용들에 쓴 GitHub 토큰(이 저장소만, Administration·Contents·Issues 쓰기, 만료 1일)을 만들었다. 시험이 끝나 지우도록 안내했다 · `infra/github/` 적용 · 사용자, 세션 안내
