# 이미 있는 프로덕션 설정을 Terraform 으로 가져오기 — #299

상태: 사용자 승인(2026-12-22). 1단계는 같은 날 적용했다(§6 '언제' 는 여행 뒤로 잡았으나 사용자가 바로 하기로 함). 2단계도 사용자가 여행 전으로 당겼다(2026-12-22). 옮기는 순서는 `infra/README.md` '비밀 11개를 보관함으로 옮기기' 를 따른다.

## 1. 왜

#292 에서 정한 "사람이 콘솔에서만 할 수 있는 것 빼고 모두 Terraform" 의 두 번째 단계다. 지금 Vercel 프로덕션 설정은 대시보드에서 손으로 고친다. 2026-12-21 에는 시험 서버 키를 고치려다 프로덕션 줄을 고쳐 지도 기능이 약 1시간 40분 멈췄다. 코드로 두면 바뀌는 것이 PR 과 plan 에 먼저 보인다.

비밀 11개는 지금 Vercel 에만 있고 Vercel 은 Sensitive 값을 다시 보여 주지 않는다. 운영자의 비밀번호 관리자에도 없다(2026-12-22 확인: 시험 서버 상태 파일, 프로젝트 6개의 Secret Manager, Cloud Shell 파일에서도 나오지 않음). 원본을 한곳에 만든다.

## 2. 목표·비목표·실패 조건

목표
- Vercel 프로젝트 설정·로그인 보호, 프로덕션 환경 변수 22개, 오류 알림 모니터 둘, 프로덕션 지도 브라우저 키가 코드에 있고, 적용 뒤 plan 이 `No changes.` 다.
- 비밀 11개의 원본이 Secret Manager 에 있다. 비밀을 바꾸는 길은 "보관함에 새 판 → 코드에서 번호 올림 → 적용" 하나다.

비목표
- Actions 로 적용하기(#300). 프로덕션 도메인(#274 에서 바꿀 때 함께). 시험 서버(`infra/staging/`)의 비밀도 Secret Manager 에서 읽게 바꾸기(되지만 이번에는 하지 않는다).
- 앱이 Secret Manager 를 직접 읽기. 앱은 지금처럼 Vercel 환경 변수를 읽는다.

실패 조건
- 값이 틀린 채 프로덕션에 들어간다. 적용이 Vercel 프로젝트나 환경 변수를 지우거나 새로 만든다. Git 연결이 끊긴다.
- 비밀 값이 상태·plan·저장소·세션에 남는다. 운영자 말고 다른 신원이 보관함을 읽을 수 있다.

## 3. 비밀을 어떻게 할지 (고른 방법)

프로덕션 환경 변수 22개 가운데 19개가 Sensitive 라 Vercel 이 값을 돌려주지 않는다. Terraform 에 넣으려면 첫 적용 때 값을 다시 보내야 한다.

| 방법 | 얻는 것 | 잃는 것 |
|---|---|---|
| **A. Secret Manager 에 두고 Terraform 이 읽어 보낸다 (고름, 사용자 결정 2026-12-22)** | 손으로 넣는 것은 한 번뿐. 원본이 생긴다. 상태에 값이 없다 | 값 4개를 새로 만든다(회원 한 번 로그아웃). 월 약 $0.30. 비밀이 있는 곳이 하나 는다 |
| B. 비밀은 콘솔에 두고 나머지만 | 새로 만들 것도 로그아웃도 없다 | 원본이 계속 Vercel 에만 있고, 대시보드에서 손으로 고치는 일이 남는다(12/21 사고의 길) |
| C. 시험 서버처럼 적용 때 손으로 입력 | 보관함이 필요 없다 | plan 때마다 11개를 넣고, 하나만 틀려도 그 기능이 멈춘다 |

값을 구하는 길:

| 비밀 | 길 | 바꿀 때 생기는 일 |
|---|---|---|
| `KAKAO_REST_API_KEY`, `NAVER_SEARCH_CLIENT_ID`, `NAVER_SEARCH_CLIENT_SECRET`, `DATA_GO_KR_SERVICE_KEY`, `GOOGLE_MAPS_SERVER_KEY`(이름 "Maps Platform API Key"), `GOOGLE_CLIENT_ID`, `OPERATOR_EMAIL` | 각 콘솔에서 지금 값을 복사 | 없음 |
| `CRON_SECRET` | 새로 만듦 | 없음(Vercel Cron 이 같은 변수를 읽는다) |
| `STATS_API_KEY` | 새로 만듦 | 클라우드 세션 환경의 네트워크 시크릿(`x-stats-key`)도 바꿔야 한다. 그 사이 통계 조회와 정리 감시(매일 14:23)가 실패한다 |
| `GOOGLE_CLIENT_SECRET` | Google 콘솔에서 두 번째 비밀을 더함(만들 때 한 번만 보인다) | 없음. 옛 비밀은 새것으로 로그인되는 것을 본 뒤에 끈다 |
| `BETTER_AUTH_SECRET` | 새로 만듦 | 회원 모두 한 번 로그아웃된다(세션 쿠키 서명이 이 값 하나로 검사된다, Better Auth 1.7.29 코드 확인). 데이터는 그대로다 |

## 4. 만드는 것

### 4.1 새 루트 `infra/vercel/`

루트를 따로 둔다. `infra/`(GCP)에 넣으면 GCP 만 고칠 때도 Vercel 토큰이 필요하고, #300 에서 루트마다 권한을 나눌 수 없다. 상태는 같은 버킷, prefix `vercel`. provider 는 `infra/staging/` 과 같은 판, Terraform 1.11 이상.

| 자원 | 내용 |
|---|---|
| `vercel_project`(가져오기) | 프레임워크, Node 판, Git 저장소·프로덕션 브랜치 `main`, OIDC 발급 방식, 로그인 보호 `standard_protection_new`(API 이름 `all_except_custom_domains`). 빌드 명령은 비워 둔다(덮어쓰지 않음 = `vercel-build` 가 돈다). 함수 지역은 `vercel.json` 의 `icn1` 이 정하므로 프로젝트 칸은 지금 값만 적는다 |
| `vercel_project_environment_variable`(가져오기) 연결 정보 8개 | `sensitive = true` 그대로, Production 만. 아래 표 |
| 같은 자원, 공개 값 3개 | `NEXT_PUBLIC_KAKAO_MAP_JS_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`. `sensitive = false` 그대로 |
| 같은 자원, 비밀 11개(2단계) | `value_wo` = 보관함에서 읽은 값, `value_wo_version` = 보관함의 판 번호 |
| `vercel_custom_monitor` 둘(가져오기) | '서버 오류(5xx)'·'앱 오류'. Production 만 세는지 이때 확인한다 |
| `google_apikeys_key`(가져오기, 지도 프로젝트) | "trip-planner 운영 브라우저". 브라우저로 나가는 공개 값이라 상태에 있어도 된다(#292 와 같은 해석) |

프로젝트와 환경 변수에는 `prevent_destroy` 를 건다. 연결 정보 8개의 값은 사람이 입력하지 않는다.

| 값의 출처 | 변수 |
|---|---|
| GCP 를 읽어서(`data`) 또는 `infra/` 와 같은 이름 규칙으로 | `CLOUD_SQL_INSTANCE`, `CLOUD_SQL_DATABASE`, `CLOUD_SQL_IAM_USER`, `GCP_WIF_AUDIENCE`, `GCP_SERVICE_ACCOUNT_EMAIL`, `MEMBER_ACCESS_BUCKET` |
| 코드에 적은 고정값 | `DB_CONNECTION`(`cloudsql`), `BETTER_AUTH_URL`(프로덕션 주소) |

이 값들은 비밀이 아니라 이름·주소라 상태 버킷(운영자만)에 남아도 된다(Claude 해석. `infra/` 상태에 이미 같은 값이 있다). 저장소에는 프로젝트 ID 를 적지 않고 `terraform.tfvars` 로 받는다.

### 4.2 보관함 — `infra/`(DB 프로젝트)

- Secret Manager API 를 켜고 `google_secret_manager_secret` 11개(**이름만**, 서울에만 저장, 지우기 막음). 값(판)은 Terraform 이 만들지 않는다. 운영자가 `gcloud secrets versions add` 로 넣는다(화면·명령 기록에 남지 않게, 줄바꿈 없이).
- 권한을 새로 주지 않는다. 읽을 수 있는 것은 프로젝트 소유자(운영자)뿐이다. 앱 서비스 계정, 시험 서비스 계정, 세션용 읽기 전용 계정에는 읽기 역할이 없다(적용 뒤 IAM 으로 확인).

### 4.3 판 번호 하나로

코드에는 비밀마다 보관함의 판 번호 하나만 적는다(`latest` 를 쓰지 않는다). 그 번호로 읽고, 그 번호가 바뀔 때만 Vercel 로 보낸다. 비밀 하나를 바꾸면 그 줄 하나만 plan 에 나온다. 옛 판은 새 값이 도는 것을 본 뒤 `destroy` 한다(끄기만 하면 요금이 계속 든다).

함께: `ci.yml` 에 이 루트의 `init`·`validate`, `infra/README.md`(루트 표, 적용 절차, 비밀 바꾸는 법, "대시보드에서 고칠 때" 를 새 길로), `docs/access-rights.md`, `docs/production-access.md`, `infra/staging/` 과 README 의 "#299" 문장 정리.

## 5. 확인한 것 (2026-12-22, provider 5.33.3)

실제 Vercel 이 아니라 컨테이너 안에 세운 가짜 API 로 가져오기 plan·apply 를 돌렸다. 진짜 응답과 칸이 다를 수 있으니 실제 판단은 운영자의 plan 으로 한다.

- Secret Manager(가짜)에서 읽은 비밀을 보내면 상태·plan 파일에 값이 없다. 번호를 올린 비밀 하나만 다시 간다. 없는 번호를 적으면 plan 이 오류로 멈춘다.
- Sensitive 변수는 가져오면 첫 plan 이 `update`(지우고 새로 만들기가 아님)이고, 적용은 그 줄 하나에 값을 다시 보낸다. 그다음 plan 은 `No changes.`
- 공개 값 변수는 가져와도 바뀌는 것이 없다.
- 프로젝트는 지금 값을 다 적으면 바뀌는 것이 없다. **`git_repository` 를 빼면 연결을 지우는 plan 이 나온다.**
- 로그인 보호를 `vercel_project_deployment_protection` 으로 나누면 프로젝트에 `manage_deployment_protection` 을 바꾸는 `update` 가 생긴다. 그래서 프로젝트 자원 안에 적는다.
- 운영자가 읽어 준 실제 값(2026-12-22)으로 응답을 맞춰 `infra/vercel/` 전체를 돌림: 가져오기 15, 바뀜 10(연결 정보 8, 모니터 2), 만들기·지우기 0. 적용 뒤 `No changes.` 다른 줄의 id 를 적으면 `delete`·`create` 가, Git 연결을 빼면 프로젝트 `update` 가 나온다. 실제 Vercel 에서 읽은 plan 도 프로젝트 바뀜 0, 모니터마다 1건이었다.
- 모니터: '서버 오류(5xx)' 는 `environment:production` 으로 거른다. **'앱 오류' 는 환경을 거르지 않아 시험 서버 오류에도 알림이 온다.** 놓치는 쪽이 아니라 더 오는 쪽이라 지금 값 그대로 가져온다. 사용자 지정 지표에 `environment` 거르기가 되는지 Vercel 문서에서 확실하지 않고, 안 되는데 넣으면 알림이 조용히 끊길 수 있다.
- `framework` 를 글자로 바로 적으면 `validate` 가 외부 주소(`api-frameworks.zeit.sh`)를 부른다. CI 가 그 주소에 매이지 않게 변수로 받는다.

## 6. 순서 — 두 단계, 비밀은 뒤에

**1단계: 비밀 아닌 것**

1. **읽기(운영자, Cloud Shell).** 모니터의 식·브라우저 키의 제한·프로젝트의 지금 값을 Terraform 이 코드로 뽑게 한다(`plan -generate-config-out`). 아무것도 바꾸지 않는다. 비밀은 나오지 않는다. 결과를 세션에 붙인다.
2. **코드(세션).** 붙인 값으로 코드를 맞춘다. PR → CI·리뷰 → `dev` → 출시 PR. `infra/` 만 바뀌므로 앱은 다시 빌드되지 않는다.
3. **적용(운영자).** plan 요약이 아래와 같을 때만 적용한다. `create`·`delete`·`replace` 가 하나라도 있으면 멈추고 세션에 붙인다.
   - 프로젝트·공개 값 3개·지도 키: 가져오기만, 바뀜 0
   - 연결 정보 8개: `update`(값만)
   - 모니터 둘: `update`(빈 메모 칸을 비우고 provider 태그를 붙임, 알림 조건은 그대로)
4. **적용 확인.** 환경 변수는 새 배포부터 들어가므로 적용만으로는 지금 서비스가 바뀌지 않는다. 바로 이어 프로덕션을 Redeploy 해 틀린 값이 뒤늦은 출시에서 터지지 않게 한다.
   - DB 연결 여섯(`DB_CONNECTION`, `CLOUD_SQL_*` 셋, `GCP_*` 둘)은 하나라도 틀리면 빌드의 `migrate:` 단계에서 멈추고 지금 배포가 그대로 남는다.
   - `BETTER_AUTH_URL`·`MEMBER_ACCESS_BUCKET` 은 빌드가 잡지 못한다. 로그아웃 뒤 다시 로그인되는지, 회원 접속기록 파일이 새로 생기는지 본다.

**2단계: 비밀** (1단계가 이상 없이 도는 것을 본 뒤, 따로 PR)

5. `infra/` 를 적용해 빈 보관함 11개를 만든다(`create` 만).
6. 운영자가 값을 넣는다(§3 표). 카카오·네이버·공공데이터·지도 서버 키는 적용 전에 확인 명령으로 실제로 불러 본다(값은 화면에 나오지 않게).
7. `infra/vercel/` 적용: 가져오기 11개, 모두 `update`. 이어서 Redeploy. 14:23(정리 감시) 직후에 한다.
8. 확인: Google 로그인, 해외·국내 장소 찾기, 운영자 화면, 정리 기록이 다음 시각에 새로 찍히는지. 곧바로 클라우드 환경의 통계 열쇠를 바꾸고 세션이 통계 주소를 연다.
9. 다 되면 옛 Google 로그인 비밀을 끈다.

두 단계 모두: 틀렸으면 앞 배포로 Instant Rollback 한다(배포는 만들 때의 값을 품는다. 옛 로그인 비밀도 품고 있어 9 전까지는 되돌릴 수 있다. 롤백 금지선 확인). 끝나면 `terraform plan` 이 `No changes.` 인지 보고 권한 기록에 줄을 더한다. 2단계까지 끝나면 #299 를 닫는다.

**언제**: 1·2 는 지금 한다. 프로덕션 적용(3 부터)은 부산 여행(12/31~1/2) **뒤**에 한다. 급하지 않은 정리인데, 여행 중 쓸 앱의 접속 정보를 여행 직전에 다시 보내거나 여행 중 로그아웃시킬 이유가 없다.

## 7. 권한·위험

- 적용용 Vercel 토큰은 팀 전체 범위라 프로덕션 환경 변수·배포를 바꿀 수 있다(#292 와 같음). 만료 1일, 끝나면 지운다. 만든 날·지운 날을 권한 기록에 적는다.
- 보관함: 프로덕션 로그인 서명 비밀까지 모이므로 프로젝트 소유자 계정이 뚫리면 함께 새는 곳이 된다. 그 계정은 지금도 DB 와 Vercel 접속을 쥐고 있어 새로 생기는 위험은 작다고 본다(Claude 판단). 권한 기록에 "운영자: 보관함 읽기·쓰기" 를 더한다.
- 비용: 11개 × $0.06/월, 6개까지 무료라 월 약 $0.30(Google 가격표, 2026-12-22 확인). 계속 드는 비용이다.
- `vercel_project` 를 Terraform 이 지우면 Vercel 프로젝트가 지워진다. `prevent_destroy` 는 코드에서 자원 블록째 지우면 막지 못하므로, README 에 "plan 에 `delete` 가 있으면 멈춘다"를 적는다. Terraform 관리에서 뺄 때는 `removed { lifecycle { destroy = false } }` 를 쓴다.
- 적용 뒤 이 설정들을 대시보드에서 고치면 다음 적용이 되돌린다. README '대시보드에서 환경 변수를 고칠 때' 에 코드로 고칠 이름을 적는다.
- PR 은 `infra/**`(위험 경로)와 `.github/**`(통제면)를 건드려 `dev` PR 과 출시 PR 모두 `human-approved` 가 필요하다.
- 회원 데이터·처리방침에는 바뀌는 것이 없다.

## 8. 만드는 사람에게 맡기는 것

- 파일 나누기·변수 이름, `import` 블록 모양, README 문장.
- 모니터가 옛 형식이라 가져올 수 없으면(문서: `querySupported: false`) 콘솔에 두고 README 표에 적는다. 새로 만들지 않는다(알림이 끊기거나 두 번 온다).
- 보관함 비밀의 이름 규칙, 값을 넣고 시험하는 명령.
