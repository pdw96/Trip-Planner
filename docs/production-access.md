# 프로덕션 접근: 막는 장치와 남는 것

세션이 프로덕션 회원 데이터에 닿을 수 있는 길과 그 길을 막는 장치를 정리한 표다(#139, #146). 처리방침(#142)의 안전성 확보조치에 옮길 내용이다. 설계: `docs/superpowers/specs/2026-12-01-operator-access-design.md`. 누가 어떤 권한을 가졌는지와 그 변경 내역은 `docs/access-rights.md`.

`CLAUDE.md` 에 있던 표를 옮겼다(2026-12-03 회고). 세션이 지킬 지시는 `CLAUDE.md` '프로덕션 접근' 에 남아 있다.

| 세션이 닿는 길 | 막는 장치(세션 밖) |
|---|---|
| 세션 환경 변수 | 프로덕션 접속 정보를 두지 않음. `DATABASE_URL` 은 세션 안 로컬 Postgres |
| Neon 커넥터 | 이 저장소의 `.claude/settings.json` deny(`mcp__Neon`, `mcp__Neon__*`). 계정 연결은 다른 프로젝트용(읽기 전용). **세션 안 장치**라 세션이 그 파일을 고치면 풀린다 — 그래서 `.claude/**` 는 위험 경로이고, 세션은 이 deny 를 지우거나 우회하지 않는다. 개발 DB 는 세션 `DATABASE_URL` 로 다룬다 |
| Vercel 커넥터 | 같은 곳에서 "쓰기/삭제 도구" 묶음 차단(배포 만들기·프로모트·롤백, 환경 변수·프로젝트 수정, 샌드박스). 읽기 전용(배포·빌드 로그·런타임 오류)은 허용 |
| Vercel 의 DB 접속 정보 | Cloud SQL(2026-12-04 부터 프로덕션)에는 비밀번호가 없다: 앱은 Vercel Production OIDC → Workload Identity → 앱 서비스 계정 IAM 로그인으로만 붙고, 그 신원은 이 프로젝트의 Production 토큰만 받는다(`infra/iam.tf`). Vercel 변수는 식별자뿐(Sensitive). 옛 Neon 접속 정보는 Storage "Production environment only" 로 Production 에만, 대시보드·CLI 에서도 읽히지 않았고, 2026-12-04 통합 연결 해제로 Vercel 에서 없어짐 |
| push 로 일어나는 프리뷰 빌드 | DB 접속 정보를 받지 않음: Neon 통합은 Production 만 연결했다가 2026-12-04 해제, Cloud SQL 신원(Workload Identity)은 Production 토큰만 받음 |
| 옛 프로덕션 비밀번호 | 교체 |
| 통계 주소 | 집계만 돌려주는 코드(위험 경로) |
| GCP 커넥터(`GCP SQL`·`GCP Logging`, 읽기 전용 계정, #146) | 그 계정의 IAM: 보기 역할 + 읽기 도구 이름 허용 목록(`infra/iam.tf`), DB 사용자 아님, 인스턴스 ExecuteSql API 꺼짐. 이 저장소 `.claude/settings.json` 의 `GCP SQL` 쓰기·SQL 실행 도구 deny(세션 안 장치). Data Access(pgAudit)·접속기록 버킷·`_Default` 로그는 읽지 못함 |
| GitHub(코드) | `main` ruleset, 위험 경로는 사람 승인(`human-approved`), 앱 코드는 AI 리뷰(`/code-review`·Codex). 사람의 코드 리뷰는 없다 |

## 남는 것

- 운영자 본인의 GCP 콘솔·Cloud Shell(프로젝트 Owner. DB 접속·소유자 조작은 접속기록 버킷과 `_Required` 에 남고 `docs/access-log-review.md` 로 점검한다)과 Neon 콘솔(Task 9 까지), 세션이 쓴 코드를 통한 의도적 우회(AI 리뷰와 위험 경로 승인으로 다룬다, 사람이 앱 코드를 읽지 않고 구조로도 막지 못함), 런타임 로그에 섞이는 값. 처리방침에 "의도적 우회까지 기술적으로 막는다"고 적지 않는다.
- Vercel 읽기 전용 묶음에는 환경 변수 값을 읽는 도구(`get_project_env`)가 남아 있다. DB 접속 정보와 비밀 키는 모두 Sensitive 라 값이 돌아오지 않는다.

## Cloud SQL (프로덕션 DB, 2026-12-04 부터)

- GCP DB 프로젝트의 서울(`asia-northeast3`) Cloud SQL PostgreSQL 18. 자원은 `infra/`(Terraform, 운영자가 Cloud Shell 에서 적용), 운영 절차는 `infra/README.md`, 전환 기록은 `docs/runbooks/2026-12-db-seoul-cutover.md`·#146.
- 운영자 DB 접속은 Auth Proxy + psql 만(Studio 안 씀), 접속기록 점검은 `docs/access-log-review.md`.
- 백업은 서울, 자동 8개(약 8일) + 시점 복원 7일.

## Neon (전환 전 프로덕션 DB — 2026-12-04 부터 읽기 전용, Task 9 에서 삭제)

- 프로젝트 `Trip-Planner`(`round-haze-44237754`, ap-southeast-1). 개인 조직이 아니라 Vercel 이 관리하는 조직 "Vercel: pdw96's projects"(`org-calm-heart-03203548`)에 있다. Vercel Storage 의 이 DB 는 "Production environment only"(접속 정보는 Production 에만, Sensitive)다.
- `main` 브랜치(기본 브랜치, Vercel 프로덕션)가 앱이 쓰는 DB 다. 회원 데이터가 있다.
- Neon 개발 브랜치 `dev` 는 #146 에서 세션 안 로컬 Postgres 로 바꿨다. 이전이 끝나면 Neon 프로젝트와 함께 지운다.
- `preview/*` 브랜치가 생기면 프로덕션 데이터 복사본이다(Neon 통합의 Preview 를 끄면 생기지 않는다, #139).
- 비밀번호 교체: Vercel Storage → Neon DB → Settings → **Rotate Secrets** 뒤 바로 프로덕션 Redeploy(지금 배포는 옛 값을 들고 있어 그 사이 DB 에 못 붙는다).
