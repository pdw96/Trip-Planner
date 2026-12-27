# infra — GCP 자원 (#146)

운영자 DB 접속기록(안전성 확보조치 기준 제8조)과 DB 서울 이전을 위한 GCP 자원. 설계 `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md` §5.6·§5.10·§5.11, 계획 Task 6.

- Terraform 루트는 다섯이다: 이 폴더(프로덕션 GCP), `staging/`(시험 서버), `github/`(저장소 흐름), `vercel/`(프로덕션 Vercel 설정), `actions/`(적용하는 GitHub Actions 의 승인 규칙·신원). `staging/`·`github/` 는 아래 '시험 서버·GitHub 흐름 (#292)', `vercel/` 은 '프로덕션 Vercel 설정 (#299)'.
- **적용**: `vercel/`·`staging/` 은 GitHub Actions 가 운영자의 승인 두 번을 받아 한다(아래 'Actions 로 적용하기'). 나머지는 **운영자가 Cloud Shell 에서** 한다. 세션과 PR 검사(CI)에는 GCP 자격이 없다(위험 경로 `infra/**`, 출시 PR 은 사람 승인).
- 프로덕션을 가리키는 값(`terraform.tfvars`, `backend.hcl`)은 커밋하지 않는다. 출력값(연결 이름 등)도 저장소·세션에 붙이지 않는다.
- Terraform 이 비밀 값을 만들지 않는다: `root_password`·비밀번호 사용자·서비스 계정 키·보관함의 값(판)이 없다(예외: 시험 서버의 `BETTER_AUTH_SECRET` 은 ephemeral 로 만들어 저장하지 않는다). 상태 파일에 비밀이 없다.

## 처음 한 번 (운영자, 콘솔)

1. GCP 프로젝트 만들기 → 크레딧이 들어가는 결제 계정에 연결.
2. Terraform 상태 버킷: 서울(`asia-northeast3`), 버전 관리 켬, 공개 접근 막음.
3. 세션용 읽기 전용 Google 계정(2단계 인증). 쓰지 않으려면 `readonly_email` 을 비운다.

## 적용 (운영자, Cloud Shell)

한 단계씩 붙여 넣고 결과를 본 뒤 다음으로 간다. `my-project-id` 처럼 적힌 자리는 실제 값으로 바꾼다(`<` `>` 를 그대로 붙이면 셸 문법 오류).

1. Terraform 설치(한 번만). Cloud Shell 에는 없고, `apt` 로 깔면 다시 열 때 사라지므로 홈 폴더에 둔다. 세션 설정 스크립트·CI(`.github/workflows/ci.yml`, #202)와 같은 판이다. 올릴 때 셋을 함께 올린다.

   ```sh
   cd ~ && V=1.17.3
   curl -fsSLO https://releases.hashicorp.com/terraform/${V}/terraform_${V}_linux_amd64.zip
   curl -fsSLO https://releases.hashicorp.com/terraform/${V}/terraform_${V}_SHA256SUMS
   grep linux_amd64.zip terraform_${V}_SHA256SUMS | sha256sum -c -
   mkdir -p ~/bin && unzip -o terraform_${V}_linux_amd64.zip terraform -d ~/bin && rm terraform_${V}_*
   export PATH="$HOME/bin:$PATH" && terraform version
   ```

2. 저장소와 프로젝트. 프로젝트 ID 는 `gcloud projects list` 의 `PROJECT_ID` 칸(이름과 다를 수 있다).

   ```sh
   git clone https://github.com/pdw96/Trip-Planner && cd Trip-Planner/infra
   gcloud config set project my-project-id
   # 새 프로젝트는 Terraform 이 다른 API 를 켜기 전에 이 셋이 먼저 켜져 있어야 한다.
   gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com iam.googleapis.com
   ```

3. 값 채우기: `cp terraform.tfvars.example terraform.tfvars && cloudshell edit terraform.tfvars`(`log_bucket_locked = false` 그대로), `cp backend.hcl.example backend.hcl && cloudshell edit backend.hcl`(상태 버킷 이름). 결제 계정 ID 는 콘솔 결제 → 계정 관리, Vercel 팀 slug 는 `vercel.com/<slug>`.

4. 계획과 요약. 세션에는 plan 전체가 아니라 마지막 명령의 출력(동작과 자원 주소)만 붙여 준다(프로젝트 ID·이메일·결제 계정 같은 값이 빠지게).

   ```sh
   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.out
   terraform show -json plan.out | jq -r '.resource_changes[] | "\(.change.actions | join(",")) \(.address)"'
   ```

   세션이 요약에서 보는 것: `delete` 0, 만들 자원 목록이 이 폴더와 같음. 값(edition·tier·지역·보관 기간)은 코드가 정하므로 저장소의 `*.tf` 로 검토한다.

5. 세션 확인 뒤 `terraform apply plan.out`. Cloud SQL 인스턴스는 5~15분 걸린다. `API has not been used in project … or it is disabled` 는 방금 켠 API 가 퍼지는 중이라는 뜻이니 몇 분 뒤 4·5 를 다시 한다(만든 것은 건너뛴다). 다른 오류는 오류 부분만 세션에 붙인다.

다시 열었을 때(Cloud Shell 은 홈 폴더만 남는다): `export PATH="$HOME/bin:$PATH" && cd ~/Trip-Planner/infra && git pull`.

## DB 초기 설정 (운영자, Cloud SQL Studio)

초기 설정만 기본 사용자 `postgres`(`cloudsqlsuperuser`)로 한다. 운영자 IAM 사용자는 `cloudsqlsuperuser` 에 넣지 않는다(자기 기록을 끌 수 없게).

1. 콘솔 → Cloud SQL → 사용자 → `postgres` 비밀번호를 **무작위로 재설정**(어디에도 저장하지 않음).
2. Cloud SQL Studio 에 `postgres` 로 `trip_planner` DB 에 접속해 실행(`<앱 사용자>` = 출력 `cloud_sql_iam_user`, `<운영자>` = `operator_email`):

   ```sql
   CREATE EXTENSION IF NOT EXISTS pgaudit;
   GRANT "<앱 사용자>" TO postgres;          -- 소유자를 넘기려면 postgres 가 그 역할의 멤버여야 한다
   ALTER DATABASE trip_planner OWNER TO "<앱 사용자>";
   ALTER SCHEMA public OWNER TO "<앱 사용자>";
   GRANT "<앱 사용자>" TO "<운영자>";         -- 복원 때 SET ROLE 용(계획 Task 8)
   ALTER ROLE "<운영자>" SET pgaudit.log = 'all';
   REVOKE "<앱 사용자>" FROM postgres;
   ```

3. `postgres` 비밀번호를 **다시 무작위로 재설정**해 버린다. 두 재설정은 Admin Activity 기록에 남는다.
4. 운영자 IAM 사용자로 Studio 에 다시 접속해 확인: `SELECT 1;` 은 되고, `ALTER ROLE "<운영자>" RESET pgaudit.log;` 는 거부돼야 한다.

## 기록이 들어오는지 확인한 뒤 잠그기 (운영자)

1. 시험: 운영자 IAM 사용자로 Studio 에서 `SELECT count(*) FROM pg_tables;`
2. 로그 탐색기(로깅 → 로그 스토리지 → `access-log` → 로그 보기) → 세 가지가 보이는지. 세션에는 **칸 이름만**(식별자·시각·IP·문장·종류가 어느 칸인지) 알려 준다.
   - `"pg_tables"`: pgAudit 기록(`cloudsql.instances.query`, `protoPayload.request.user`·`statement`·`command`·`auditClass`).
   - `protoPayload.methodName="cloudsql.instances.login"`: IAM 로그인. pgAudit 와 `request.databaseSessionId` 로 이어진다.
   - `textPayload:"connection authorized" OR textPayload:"disconnection"`: 로그인·로그아웃. `cloudsqladmin`(Google 상태 점검, 30초마다)은 싱크에서 뺀다.
   - 첫 적용(2026-12-03)에서 본 것: 위 셋은 들어오고, Studio 로그인 기록에는 `requestMetadata.callerIp` 가 없다(접속지는 계획 Task 8 에서 정한다). 권한이 없어 **거부된** 서비스 계정 가장(`print-access-token --impersonate-service-account`)은 프로젝트 어디에도 감사 기록이 생기지 않는다. 성공한 가장은 먼저 Token Creator 를 주는 IAM 변경(Admin Activity)이 필요해 그쪽이 버킷에 남는다.
3. `terraform.tfvars` 에 `log_bucket_locked = true` → `terraform apply`. **잠금은 되돌릴 수 없다.**

## 세션용 읽기 전용 커넥터 (운영자, 계획 Task 7)

세션이 인스턴스 설정·로그 설정·Admin Activity 를 직접 확인하게, 읽기 전용 계정으로 Google 원격 MCP(Cloud SQL·Cloud Logging)를 claude.ai 사용자 지정 커넥터로 연결한다. 원격 MCP 는 그 API(`sqladmin`·`logging`)를 켜면 함께 켜진다(이미 켜져 있음). 토큰은 claude.ai 가 보관하고 세션에는 키가 없다.

막는 장치(셋):
- **IAM 허용 목록**: 읽기 전용 계정의 `roles/mcp.toolUser` 는 읽기 도구 이름(`iam.tf` 의 `readonly_mcp_tools`)일 때만 유효하다. 쓰기·SQL 실행 도구와 Google 이 나중에 더하는 도구는 호출부터 거부된다. 처음 설계한 IAM 거부 정책은 Deny Admin 역할을 조직에만 줄 수 있어 조직 없는 이 프로젝트에서 만들 수 없다.
- **자원 권한**: 그 계정은 보기 역할뿐이고 DB 사용자가 아니며(`cloudsql.instances.login`·`executeSql` 없음), 인스턴스의 ExecuteSql API 는 꺼져 있다(`data_api_access`).
- **세션 설정**: 저장소 `.claude/settings.json` 이 `GCP SQL` 커넥터의 쓰기·SQL 실행 도구를 deny 한다(세션 안 장치). 그래서 커넥터 이름은 아래 그대로 쓴다.

1. 이 PR 머지 뒤 `git pull` → 적용 4·5(`plan` 요약을 세션에 → `apply`). 예상: `update google_sql_database_instance.main`(`data_api_access` 를 적어 둠, 동작 같음), `create google_project_iam_member.readonly_mcp[0]`. `terraform.tfvars` 에 `readonly_mcp_deny` 줄이 있으면 지운다(변수를 없앴다).
2. 콘솔 프로젝트 선택기를 **Terraform 을 적용한 DB 프로젝트**로 바꾼 뒤 → **Google Auth Platform**(처음이면 시작하기). 앱의 Google 로그인용 프로젝트(지도 API 와 같은 곳)의 동의 화면·클라이언트는 건드리지 않는다 — 바꾸면 회원 로그인 화면이 바뀌거나 막힌다:
   - 브랜딩: 앱 이름(예: `trip-planner-session`), 지원 이메일은 운영자.
   - 대상: **외부**, 게시 상태 **테스트** 그대로, 테스트 사용자에 **읽기 전용 계정만** 더한다. 테스트 상태에서는 테스트 사용자만 로그인할 수 있어 다른 계정이 연결되는 것을 줄인다(프로젝트 Owner 도 막히는지는 확인하지 않았다). 대신 갱신 토큰이 7일마다 만료돼 그때 커넥터를 다시 연결한다.
   - 클라이언트 → 클라이언트 만들기: 유형 **웹 애플리케이션**, 승인된 리디렉션 URI `https://claude.ai/api/mcp/auth_callback`, **"AI 기반 에이전트에 이 클라이언트 사용" 체크**(Google 도움말 "Configure OAuth Clients for AI Agents": MCP 전용 클라이언트에 켜라고 하고, 범위·권한은 늘지 않는다). 클라이언트 보안 비밀은 claude.ai 에만 넣는다(세션·저장소에 붙이지 않는다). 한 번만 보이니 잃으면 새로 만든다.
3. claude.ai → 설정 → 커넥터 → 사용자 지정 커넥터 추가, 두 번(같은 클라이언트 ID·보안 비밀, 고급 설정에 넣음):

   | 이름 | 원격 MCP 서버 URL |
   |---|---|
   | `GCP SQL` | `https://sqladmin.googleapis.com/mcp` |
   | `GCP Logging` | `https://logging.googleapis.com/mcp` |

   연결할 때 Google 계정 선택 화면에서 **읽기 전용 계정**을 고른다. 운영자 계정으로 연결됐으면 바로 연결을 끊는다(운영자는 Owner 라 IAM 허용 목록이 걸리지 않는다).
   연결한 뒤 claude.ai 의 `GCP SQL` 도구 권한에서 쓰기·SQL 도구(`.claude/settings.json` deny 와 같은 11개)를 **차단**으로 둔다. 다른 대화·세션에서도 막힌다.
4. 새 세션을 열어 "#146 Task 7 커넥터 확인" 을 맡긴다. 도구는 프로젝트 ID 를 인자로 받는다(저장소에는 적지 않는다 — 운영자가 세션에 알려 준다). 세션은 도구 목록을 표로 정리하고, 연결된 계정이 읽기 전용 계정인지(Admin Activity 의 호출 주체) 본 뒤 인스턴스 설정 읽기 성공, `execute_sql_readonly`·쓰기 도구 거부, `_Default`·접속기록 버킷 로그 조회 거부를 확인한다. 하나라도 데이터가 보이면 커넥터를 끊는다.
   - 첫 확인(2026-12-03): 세션에는 `GCP SQL` 읽기 도구 4개와 `GCP Logging` 6개만 뜬다(쓰기·SQL 도구는 claude.ai 차단·settings deny 로 빠짐). `list_instances`·`get_instance`·`list_users`·`list_buckets` 성공(`dataApiAccess = DISALLOW_DATA_API`, 승인된 네트워크 없음, 읽기 전용 계정은 DB 사용자 아님). `_Default`·접속기록 버킷 뷰는 `Permission denied for all log views`, 프로젝트 단위 `data_access` 조회는 0건, `_Required` 의 Admin Activity 는 읽힘 — Owner 였다면 `_Default` 가 읽혔을 것이라 연결된 계정이 읽기 전용 계정임도 함께 확인된다. 허용 목록 조건식은 IAM 이 받아들였다(Admin Activity 의 `SetIamPolicy` 에 조건 그대로).

## 회원 접속기록 버킷 (운영자, #164)

회원 접속기록(회원 번호·IP·시각, 대체로 10분에 한 줄)과 탈퇴 회원 이메일(설계 `docs/superpowers/specs/2026-12-04-member-access-log-design.md` §5.5, 운영 문서 `docs/runbooks/member-access-requests.md`)을 `member-access.tf` 의 Cloud Storage 버킷에 93일 둔다. 앱은 쓰기만 하고(`roles/storage.objectCreator`) 읽기·삭제 권한이 없다. 읽기는 프로젝트 소유자(운영자)만 한다: 버킷 IAM 정책을 `member-access.tf` 가 통째로 정해(authoritative) Google 이 새 버킷에 붙이는 프로젝트 뷰어·편집자 읽기(편의 값)를 지운다. **콘솔에서 이 버킷 권한에 역할을 손으로 더하면 다음 `apply` 가 되돌린다**(바꿀 것은 `member-access.tf` 에서). 운영자가 읽으면 Storage DATA_READ 감사가 남고 싱크가 `access-log` 버킷으로 보낸다(`logging.tf` 필터의 `storage.googleapis.com` 줄).

1. **PR 머지 전**: 로그 탐색기에서 `logging.tf` 의 Storage 필터를 그대로 넣어 본다(`resource.labels.bucket_name` 은 아직 없는 버킷 이름 `<프로젝트 ID>-member-access`). 이 버킷 말고 다른 버킷 읽기가 걸리지 않아야 한다. 적용 전에는 버킷도 DATA_READ 도 없어 어떤 필터든 0건이라, 이 단계는 질의 문법만 확인한다. 실제 안전장치는 `resource.labels.bucket_name` 이 이 버킷 이름과 정확히 같은지(`=`, 부분 일치 아님) 보는 것이다. 잠근 `access-log` 버킷은 400일 동안 지울 수 없어, 필터가 넓으면 잘못 들어온 기록도 못 지운다.
2. 머지 뒤 `git pull` → 적용 4·5(`plan` 요약을 세션에 → `apply`). 예상(`delete` 0): `create google_storage_bucket.member_access`, `create google_storage_bucket_iam_policy.member_access`(정책을 만드는 `data.google_iam_policy.member_access` 는 읽기라 집계에 안 들어간다), `create google_project_iam_audit_config.storage`, `create google_project_service.apis["storage.googleapis.com"]`, `update google_logging_project_sink.access_log`(필터).
3. 확인(콘솔 → Cloud Storage → 버킷):
   - 보호 → 보존 정책 93일, **잠금 아님**. 수명 주기 규칙 `Delete` 나이 93일. 소프트 삭제 정책 없음(0). 객체 버전 관리 꺼짐. 공개 접근 방지 적용, 균일한 버킷 수준 액세스.
   - 권한 → 주 구성원이 아래 둘뿐이다. 그 밖의 항목(`projectEditor`·`projectViewer`, 개인 계정, 다른 서비스 계정)이 있으면 안 된다.
     - 앱 서비스 계정(`trip-planner-app`): `Storage 객체 생성자` 하나.
     - `projectOwner:<프로젝트 ID>`: `기존 버킷 소유자`(Storage Legacy Bucket Owner)·`기존 객체 소유자`(Storage Legacy Object Owner).
   - IAM 및 관리자 → 감사 로그 → Cloud Storage 에 **데이터 읽기**만 켜짐(데이터 쓰기·관리자 읽기 꺼짐).
4. 출력 `member_access_bucket` 을 Vercel Production 에 `MEMBER_ACCESS_BUCKET` 으로 넣는다(비밀은 아니지만 Sensitive 로 넣어도 된다). 환경 변수는 새 배포부터 들어가므로 Redeploy 한다.
5. 기록이 한 건 이상 쌓인 뒤 운영자가 콘솔에서 이 버킷의 객체를 한 번 나열해 본다. 몇 분 뒤 로그 탐색기 → `access-log` 로그 뷰에서 `protoPayload.serviceName="storage.googleapis.com"` 으로 그 읽기가 남았는지 본다. 세션에는 남았는지만 알린다(내용은 붙이지 않는다). 앱의 쓰기는 남지 않는 것이 정상이다. 같은 뷰에서 `protoPayload.serviceName="storage.googleapis.com"` 로 조회한 결과의 버킷이 모두 이 버킷인지도 확인한다(다른 버킷이 보이면 필터가 넓은 것이니 세션에 알린다).

프로젝트 전체 Storage DATA_READ 는 이 프로젝트의 다른 버킷(예: Terraform 상태가 이 프로젝트에 있으면 그 버킷) 읽기도 `_Default` → `default-seoul`(30일)에 남긴다. 객체 이름에 회원 데이터가 없어 해롭지 않다.

## 기본 로그 버킷을 서울로 (#197)

Google 이 프로젝트마다 만드는 `_Default` 버킷은 리전 `global`(세계 어느 데이터센터에나 둘 수 있음)이고 위치를 바꿀 수 없다. 처리방침은 운영자 접속기록 등을 서울에 둔다고 적으므로, 서울 버킷 `default-seoul`(30일)을 만들고 `_Default` 싱크의 목적지를 그리로 바꾼다(`logging.tf`, Cloud Logging 안내 'Regionalize your logs' 와 같은 방법). 이미 global 에 쌓인 로그는 옮길 수 없어 `_Default` 버킷 보관을 1일로 줄여 지운다 — 줄이면 Google 이 7일 유예 뒤 지운다. 유예 중에는 조회되지 않고, 보관을 다시 늘리면 되살릴 수 있다. 유예가 끝나면 되살릴 수 없다.

처리방침 시행일(2026-12-12) 전에 옛 로그가 지워지도록 **2026-12-05 까지** 적용한다. 늦어지면 적용일 + 7일까지 global 에 남은 기간을 `docs/access-log-review.md` 점검 기록에 적는다.

0. 적용 전 `gcloud logging sinks describe _Default` 의 `exclusions` 가 비었는지 본다. Terraform 이 싱크를 넘겨받으면 제외 필터를 비운다(이 코드는 제외 필터를 두지 않는다). 있으면 세션에 이름만 알린다.
1. 이 PR 머지 뒤 `git pull` → 적용 4(`plan` 요약을 세션에). 예상(`delete` 0):
   - `create google_logging_project_bucket_config.default_seoul`
   - `create google_logging_project_sink.default`(이미 있는 `_Default` 싱크를 넘겨받아 목적지를 바꾼다)
   - `create google_logging_project_bucket_config.default_global`(이미 있는 `_Default` 버킷을 넘겨받아 보관 30일 → 1일)
2. 세션 확인 뒤 적용 5(`terraform apply plan.out`). 이어서 `terraform plan` 을 한 번 더 해 `No changes.` 인지 본다(남는 차이가 있으면 그 줄만 세션에).
3. 확인(운영자, 콘솔 → 로깅):
   - 로그 라우터 → `_Default` 싱크의 대상이 `…/locations/asia-northeast3/buckets/default-seoul`.
   - 로그 스토리지 → `default-seoul` 리전 `asia-northeast3`·보관 30일, `_Default` 보관 1일.
   - 몇 분 뒤 로그 탐색기 → 범위 수정 → 로그 뷰 `default-seoul` / `_AllLogs` 에 새 항목이 들어오는지(앱이 DB 에 붙으면 `postgres.log` 가 생긴다). 세션에는 들어왔는지만 알린다(내용은 붙이지 않는다).
4. 세션은 읽기 전용 커넥터의 `get_bucket` 으로 두 버킷의 위치·보관 기간을 다시 본다. 싱크 설정은 커넥터 도구에 없어 운영자 확인(3)으로 갈음한다.

이 적용은 다음 월간 점검에 `CreateBucket`(Q2 의 `ConfigServiceV2`)·`UpdateSink`·`UpdateBucket`(Q3) 으로 나온다(`docs/access-log-review.md` 점검 기록에 #197 사유로 적는다).

남는 global: `_Required`(Admin Activity·System Event, 400일, 바꿀 수 없음 — 운영자·서비스 계정의 관리 조작이고 회원 값은 들어가지 않는다고 본다), 로그 탐색기의 최근·저장한 쿼리(조직 없는 프로젝트는 위치를 정할 수 없다). 그래서 로그 탐색기 필터에 회원 값(이메일 등)을 직접 쓰지 않는다.

## Actions 로 적용하기 (#300)

`infra/vercel/`(프로덕션 Vercel 설정)과 `infra/staging/`(시험 서버)은 GitHub Actions(`.github/workflows/terraform.yml`)가 적용한다. 설계 `docs/superpowers/specs/2026-12-22-terraform-actions-design.md`. `infra/`·`infra/github/`·`infra/actions/` 는 지금처럼 운영자가 Cloud Shell 에서 적용한다(Actions 가 회원 DB 와 자기 승인 규칙을 바꾸지 못하게).

아래 '처음 설정' 이 끝나고 저장소 변수 `TERRAFORM_ACTIONS` 가 `on` 이 되기 전에는 아무것도 돌지 않는다. 그때까지는 '비상 절차' 로 적용한다.

### 평소 흐름

1. 설정을 고친 PR 이 머지된다. `infra/staging/` 은 `dev` 머지 뒤, `infra/vercel/` 은 출시 PR 이 `main` 에 머지된 뒤 돈다. 그 폴더의 `.tf` 가 바뀌지 않은 머지는 승인을 묻지 않는다.
2. **승인 ①**(`terraform-…-plan`): 저장소 Actions → `terraform` 실행 → Review deployments. 무엇을 고친 머지인지 요약에 나온다. 승인해야 비밀을 읽을 수 있다.
3. plan 이 돌고 바뀌는 것이 요약에 나온다. 바뀌는 것이 없으면 여기서 끝난다. 지우기·다시 만들기·허용 목록에 없는 바뀜은 **적용하지 않고 멈춘다**. 세션에 알린다.
4. **승인 ②**(`terraform-…-apply`): 요약이 PR 에 적힌 것과 같을 때만 승인한다. 승인한 plan 그대로 적용하고, 다시 plan 해 남은 차이가 없는지 본다. **하루 안에** 승인한다(plan 파일이 하루 뒤 지워진다. 지났으면 손으로 다시 시작한다).
5. 환경 변수가 바뀌었으면 그 환경의 배포를 Redeploy 한다(환경 변수는 새 배포부터 들어간다).

- 승인은 운영자만 한다. 세션은 요약을 읽고 PR 에 적은 예상과 같은지 알려 준다.
- 승인을 미룬 사이 설정이 또 바뀌었으면 옛 실행은 "더 새 실행을 쓰세요" 로 멈춘다. 새 실행이 없으면 손으로 시작한다: Actions → `terraform` → Run workflow → 브랜치 `main`(프로덕션) 또는 `dev`(시험 서버).
- apply 가 실패하면 일부만 적용됐을 수 있다. 손으로 다시 시작해 남은 차이를 본다.
- 요약의 `(비움)` 은 있던 설정이 없어진다는 뜻이다. PR 에 적힌 것이 아니면 승인하지 않는다.
- `Error acquiring the state lock` 으로 멈추면 다른 적용이 돌고 있거나, 적용이 중간에 끊겨 잠금이 남은 것이다. 도는 실행이 없는데도 되풀이되면 세션에 알린다. 푸는 법: '비상 절차' 처럼 그 폴더에서 `terraform init` 한 뒤 `terraform force-unlock <오류에 나온 ID>`. **도는 적용이 있을 때 풀면 상태가 깨질 수 있다.**
- **Actions 가 적용하지 않는 것**: 오류 알림 모니터 둘(Vercel 이 알림을 고치는 권한을 주지 않는다), 시험 환경 자체·시험 DB·시험 서비스 계정. 요약에 "운영자가 Cloud Shell 에서 적용합니다" 가 나오면 '비상 절차' 로 한다. 시험 주소는 Terraform 이 관리하지 않는다(아래 '시험 주소').
- 실행 기록은 누구나 본다. 요약에는 자원 주소와 바뀌는 칸 이름만 나오고 값은 나오지 않는다.

### 처음 설정 (운영자, 한 번)

코드가 `main` 에 출시된 뒤, 한 단계씩 하고 결과를 세션에 알린다. 1~6 은 같은 Cloud Shell 창에서 한다(창을 다시 열었으면 1 의 첫 블록부터).

**먼저 볼 것(콘솔).** GitHub·Google 계정에 2단계 인증이 켜져 있다. GitHub → Settings → Applications → Installed GitHub Apps → Claude → Configure 의 권한에 **Deployments 쓰기가 없다**(있으면 세션이 승인할 수 있게 되니 멈추고 알린다).

1. **보관함 둘과 읽기 기록(`infra/`).**

   ```sh
   export PATH="$HOME/bin:$PATH"; cd ~/Trip-Planner && git checkout main && git pull && cd infra
   P=$(terraform output -raw cloud_sql_instance_connection_name | cut -d: -f1)
   B=$(sed -nE 's/^bucket *= *"([^"]+)".*/\1/p' backend.hcl); [ -n "$P" ] && [ -n "$B" ] && echo 준비됨
   ```

   이어서 위 '적용' 4·5 대로 plan·apply 한다. 예상은 `create` 3개뿐이다: `google_secret_manager_secret.vercel_staging[…]` 2개, `google_project_iam_audit_config.secretmanager`. 새 보관함 둘은 **지우기 전까지 월 약 $0.12 가 든다.**

2. **상태 버킷 확인과 plan 파일 자동 지우기.**

   ```sh
   gcloud storage buckets describe "gs://$B" --format=json | jq '{uniform_bucket_level_access, public_access_prevention, versioning_enabled, lifecycle_config}'
   ```

   `uniform_bucket_level_access` 가 `true` 여야 한다(아니면 멈춘다. 폴더별 권한이 걸리지 않는다). 아래는 `plans/` 만 하루 뒤 지우고 옛 판도 하루 뒤 지우는 규칙을 **있는 규칙에 더한다**. 상태 파일은 건드리지 않는다.

   ```sh
   gcloud storage buckets describe "gs://$B" --format=json | jq '{rule: ([(.lifecycle_config.rule // [])[] | select(.condition.matchesPrefix != ["plans/"])] + [
     {action: {type: "Delete"}, condition: {age: 1, isLive: true, matchesPrefix: ["plans/"]}},
     {action: {type: "Delete"}, condition: {daysSinceNoncurrentTime: 1, matchesPrefix: ["plans/"]}}])}' > ~/lifecycle.json
   cat ~/lifecycle.json
   ```

   새로 더한 두 규칙에 모두 `plans/` 가 있는지 보고:

   ```sh
   gcloud storage buckets update "gs://$B" --lifecycle-file="$HOME/lifecycle.json" && rm ~/lifecycle.json
   ```

3. **값 파일 올리기.** 먼저 시험 서버 파일의 `secrets_version` 을 본다. `1` 이거나 아무것도 나오지 않아야 한다. 다른 숫자면 멈추고 세션에 알린다(코드의 판 번호를 맞춰야 한다).

   ```sh
   cd ~/Trip-Planner/infra
   grep -E '^secrets_version' staging/terraform.tfvars
   ```

   ```sh
   sed -i '/^secrets_version/d' staging/terraform.tfvars
   for r in vercel staging; do gcloud storage cp "$r/terraform.tfvars" "gs://$B/vars/$r.tfvars"; done
   gcloud storage ls "gs://$B/vars/"   # 두 줄
   ```

4. **시험 서버 비밀 둘을 보관함에.** 지금 시험 서버가 쓰는 값 그대로 넣는다(비밀번호 관리자의 시험 비밀번호, 지도 프로젝트의 `trip-planner-staging-server` 키). 글자는 보이지 않고 길이만 나온다. 두 줄 모두 `version [1]` 이어야 한다. 아니면 멈춘다.

   ```sh
   ask() { local v; read -rsp "$1: " v; echo; v=$(printf %s "$v" | tr -d '[:space:]'); printf -v "$1" %s "$v"; echo "  길이 ${#v}"; }
   put() { printf %s "$2" | gcloud secrets versions add "$1" --project="$P" --data-file=- 2>&1 | grep -oE 'version \[[0-9]+\]|ERROR.*' | sed "s/^/$1 /"; }
   ask STAGING_LOGIN_PASSWORD; ask GOOGLE_MAPS_SERVER_KEY
   ```

   길이는 시험 비밀번호 32 이상, 지도 키 39 다. 맞으면:

   ```sh
   put vercel-staging-STAGING_LOGIN_PASSWORD "$STAGING_LOGIN_PASSWORD"; put vercel-staging-GOOGLE_MAPS_SERVER_KEY "$GOOGLE_MAPS_SERVER_KEY"
   unset STAGING_LOGIN_PASSWORD GOOGLE_MAPS_SERVER_KEY
   ```

5. **승인 규칙과 신원(`infra/actions/`).** 토큰 둘을 만든다. 둘 다 만료 1일이고 끝나면 지운다.
   - GitHub: Settings → Developer settings → Fine-grained tokens, 저장소 `pdw96/Trip-Planner` 하나, 권한 Administration 읽기·쓰기, Secrets 읽기·쓰기, Actions 읽기.
   - Vercel: Account Settings → Tokens, 범위 팀.

   ```sh
   cd ~/Trip-Planner/infra/actions
   { grep -E '^(project_id|maps_project_id|vercel_team_id|vercel_project_id) ' ../staging/terraform.tfvars; echo "state_bucket = \"$B\""; } > terraform.tfvars && wc -l terraform.tfvars   # 5
   sed 's/^prefix.*/prefix = "actions"/' ../staging/backend.hcl > backend.hcl && grep prefix backend.hcl
   gcloud services enable iam.googleapis.com --project="$(sed -nE 's/^maps_project_id *= *"([^"]+)".*/\1/p' terraform.tfvars)"
   read -rsp 'GitHub 토큰: ' GITHUB_TOKEN; echo; export GITHUB_TOKEN
   read -rsp 'Vercel 토큰: ' VERCEL_API_TOKEN; echo; export VERCEL_API_TOKEN
   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.out
   terraform show -json plan.out | jq -r '.resource_changes[] | "\(.change.actions | join(",")) \(.type)"' | sort | uniq -c
   ```

   예상은 모두 `create`, 합계 92개다. 세션에 붙이고 확인을 받은 뒤:

   ```sh
   terraform apply plan.out
   terraform output -json vercel_permissions
   ```

   `정책 … 의 쓰기 권한이 정한 것과 다릅니다` 로 멈추거나 권한 출력이 설계 §5.3 과 다르면 6 으로 가지 않는다. 출력에는 비밀이 없으니 세션에 붙인다.

   끝나면 `unset GITHUB_TOKEN VERCEL_API_TOKEN` 하고 토큰 둘을 지운다. 그다음 GitHub → 저장소 Settings → Environments 에서 `terraform-` 넷을 하나씩 열어 본다: Required reviewers 가 나, Allow administrators to bypass 가 **꺼짐**, 브랜치가 `vercel` 은 `main`·`staging` 은 `dev` 하나뿐.
6. **스위치.** GitHub → 저장소 Settings → Secrets and variables → Actions → Variables → New repository variable: 이름 `TERRAFORM_ACTIONS`, 값 `on`.
7. **첫 실행.** Actions → `terraform` → Run workflow 를 `dev` 로 한 번, `main` 으로 한 번. 승인 ① 뒤 둘 다 "바뀌는 것 없음" 이어야 한다. 아니면 승인 ② 를 누르지 않고 세션에 알린다.
   - 시험 서버의 `BETTER_AUTH_SECRET` 이 바뀐다고 나오면 3 의 번호가 맞지 않은 것이다.
   - 권한이 모자라 멈추면(`403`, `PERMISSION_DENIED`) 콘솔에서 넓은 역할을 주지 않는다. 세션이 모자란 권한만 코드에 더한다.
8. **한 바퀴.** 세션이 해 없는 변경 하나를 `dev` 에 올리면 승인 ①·② 로 적용까지 해 본다. 세션이 `docs/access-rights.md` 에 줄을 더한다.

### 멈추기와 비상 절차

- **멈추기**: 변수 `TERRAFORM_ACTIONS` 를 지우거나 `off` 로 바꾼다. 열쇠까지 없애려면 `infra/actions/` 에서 `terraform destroy -target=vercel_oidc_federation_policy.terraform -target=google_service_account_iam_member.wif`(5 처럼 토큰을 넣고. `create`·`update` 가 없는지 보고 승인).
- **Cloud Shell 에서 적용**(Actions 가 고장 났을 때, Actions 가 적용하지 않는 것을 바꿀 때). 첫 줄의 `R` 에 폴더(`vercel` 이나 `staging`)를 적는다. 브랜치는 폴더가 정한다(`vercel` 은 `main`, `staging` 은 `dev`). 비밀은 보관함에서 읽으므로 넣지 않는다. Vercel 토큰(팀 범위, 만료 1일)은 **프로덕션을 바꿀 수 있는 열쇠다**. 끝나면 바로 지운다.

  ```sh
  R=staging; export PATH="$HOME/bin:$PATH"
  case "$R" in vercel) BR=main;; staging) BR=dev;; *) BR=틀린-폴더;; esac
  cd ~/Trip-Planner && git checkout "$BR" && git pull && cd "infra/$R" && pwd
  read -rsp 'Vercel 토큰: ' VERCEL_API_TOKEN; echo; export VERCEL_API_TOKEN
  terraform init -backend-config=backend.hcl
  terraform plan -out=plan.out
  terraform show -json plan.out | jq -r '.resource_changes[] | . as $r | (.change.before // {}) as $b | (.change.after // {}) as $a | "\(.change.actions | join(",")) \(.address) [\([$a | keys[] | select($a[.] != $b[.])] | join(","))]"' | grep -v '^no-op'
  ```

  PR 에 적힌 예상과 같은지 세션과 본 뒤 `terraform apply plan.out`, 이어서 `terraform plan` 이 `No changes.` 인지 보고 `unset VERCEL_API_TOKEN`, 토큰 지우기. `terraform.tfvars` 를 고쳤으면 '처음 설정' 3 의 `cp` 로 버킷에도 올린다(올리지 않으면 Actions 가 옛 값으로 되돌린다).

## 프로덕션 Vercel 설정 (#299, `infra/vercel/`)

설계 `docs/superpowers/specs/2026-12-22-production-terraform-import-design.md`. 콘솔에서 만든 것을 가져와(import) 관리한다: Vercel 프로젝트 설정·로그인 보호, 프로덕션 환경 변수 22개(비밀이 아닌 11개, 비밀 11개), 오류 알림 모니터 둘, 프로덕션 지도 브라우저 키. 비밀 11개의 원본은 Secret Manager 에 있다(아래 '비밀 11개를 보관함으로 옮기기'·'비밀 바꾸기'. 2026-12-22 에 옮겼다).

1단계(비밀 아닌 것) 첫 적용은 2026-12-22 에 끝났다: 가져오기 15·바뀜 10, 이어서 `No changes.`, Redeploy 뒤 빌드의 `migrate:`·로그인·지도 정상. 아래는 그때 한 순서다. 다음부터는 위 'Actions 로 적용하기' 를 따른다(3번은 연결 정보를 바꿀 때 '비상 절차' 로 plan 해서 본다).

1. Vercel 토큰(팀 범위, 만료 1일)을 만든다. 프로덕션을 바꿀 수 있는 열쇠다(만드는 법은 아래 '시험 서버' 의 '적용 순서' 3).
2. 값 파일과 plan. tfvars 의 여섯 값은 `infra/staging/terraform.tfvars` 에서 옮긴다.

   ```sh
   cd ~/Trip-Planner && git checkout main && git pull && cd infra/vercel
   grep -E '^(project_id|maps_project_id|vercel_team_id|vercel_project_id|kakao_js_key|google_maps_map_id) ' ../staging/terraform.tfvars > terraform.tfvars && wc -l terraform.tfvars   # 6
   sed 's/^prefix.*/prefix = "vercel"/' ../staging/backend.hcl > backend.hcl && grep prefix backend.hcl
   read -rsp 'Vercel 토큰: ' VERCEL_API_TOKEN; echo; export VERCEL_API_TOKEN
   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.out
   terraform show -json plan.out | jq -r '.resource_changes[] | . as $r | (.change.before // {}) as $b | (.change.after // {}) as $a | "\(.change.actions | join(",")) \(.address) [\([$a | keys[] | select($a[.] != $b[.])] | join(","))]"'
   ```

   첫 적용의 예상(`Plan: 15 to import, 0 to add, 10 to change, 0 to destroy`). 대괄호는 바뀌는 칸이다(값은 나오지 않는다):

   | 자원 | 예상 |
   |---|---|
   | `vercel_project.this`, `google_apikeys_key.browser`, `vercel_project_environment_variable.public[…]` 3개 | `no-op`, `[]` |
   | `vercel_project_environment_variable.connection[…]` 8개 | `update`, `[value]` — Vercel 이 Sensitive 값을 돌려주지 않아 같은 값을 다시 보낸다 |
   | `vercel_custom_monitor.server_error`·`.app_error` | `update`, `[investigation_prompt]` — 빈 메모를 비우고 태그 `terraform-provider-vercel` 를 붙인다. 알림 조건은 그대로 |

   **이 표와 하나라도 다르면 적용하지 않고 세션에 붙인다.** 특히 `create`·`delete` 가 있거나, `vercel_project.this` 가 `update` 이거나, 연결 정보에 `value` 말고 다른 칸이 있을 때.
3. 연결 정보가 지금 프로덕션과 같은지 plan 은 알려 주지 못한다(Vercel 이 옛 값을 숨긴다). 프로덕션에 넣었던 원본인 `infra/` 출력과 견준다. 값은 나오지 않는다. 여섯 줄 모두 `같음` 이어야 하고, `다름` 이 있거나 여섯 줄이 아니면 적용하지 않는다:

   ```sh
   O=$(cd .. && terraform output -json)
   terraform show -json plan.out | jq -r --argjson o "$O" '{CLOUD_SQL_INSTANCE: "cloud_sql_instance_connection_name", CLOUD_SQL_DATABASE: "cloud_sql_database", CLOUD_SQL_IAM_USER: "cloud_sql_iam_user", GCP_WIF_AUDIENCE: "gcp_wif_audience", GCP_SERVICE_ACCOUNT_EMAIL: "gcp_service_account_email", MEMBER_ACCESS_BUCKET: "member_access_bucket"} as $m | .resource_changes[].change.after | select(.key? and $m[.key]) | "\(if .value == $o[$m[.key]].value then "같음" else "다름" end) \(.key)"'
   ```

   나머지 둘(`DB_CONNECTION` = `cloudsql`, `BETTER_AUTH_URL` = 프로덕션 주소)은 코드에 적힌 값이다.
4. 세션 확인 뒤 `terraform apply plan.out`. 이어서 `terraform plan` 이 `No changes.` 인지 본다. `unset VERCEL_API_TOKEN` 하고 토큰을 지운다.
5. **바로 프로덕션을 Redeploy 한다.** 환경 변수는 새 배포부터 들어가, 미루면 틀린 값이 다음 출시에서 터진다. 빌드 로그의 `migrate:` 줄과 READY(세션), 로그아웃 뒤 Google 로그인과 여행 열기, 회원 접속기록 버킷에 새 파일이 생기는지(운영자)를 본다. 틀렸으면 아래 '대시보드에서 환경 변수를 고칠 때' 의 되돌리기를 따른다.
6. 세션이 `docs/access-rights.md` 에 줄을 더한다.

그 뒤로 이 설정은 코드로만 바꾼다. 대시보드에서 고치면 다음 적용이 되돌린다. 관리에서 뺄 때는 블록을 그냥 지우지 말고 `removed { lifecycle { destroy = false } }` 를 쓴다 — 블록째 지우면 `prevent_destroy` 도 함께 사라져 Vercel 프로젝트가 지워질 수 있다.

### 비밀 11개를 보관함으로 옮기기 (처음 한 번, #299 2단계)

2026-12-22 에 끝났다. 아래는 그때 한 순서다. 다음부터는 '비밀 바꾸기' 를 따른다.

원본을 Secret Manager(`infra/secrets.tf` 가 만드는 `vercel-production-<이름>`, 서울)에 두고 `infra/vercel/secrets.tf` 가 읽어 Vercel 로 보낸다. 그때 읽을 수 있는 것은 프로젝트 소유자(운영자)뿐이었다(#300 의 처음 설정 뒤로는 승인받은 Actions 신원도 자기 폴더의 것을 읽는다). PR 이 `main` 에 머지된 뒤, 만료 세션 정리 감시(매일 14:23)가 지나간 다음에 한다. **회원이 모두 한 번 로그아웃된다**(`BETTER_AUTH_SECRET` 을 새로 만든다. 데이터는 그대로).

1. **보관함 만들기.** `cd ~/Trip-Planner && git checkout main && git pull && cd infra` 뒤 위 '적용' 4·5 대로 plan·apply 한다. 예상은 `create` 12개뿐이다: `google_project_service.apis["secretmanager.googleapis.com"]` 과 `google_secret_manager_secret.vercel_production[…]` 11개. 막 켠 API 가 퍼지는 중이면 `API has not been used` 로 멈춘다 — 몇 분 뒤 plan 부터 다시 한다.

   값을 넣기 전에 누가 읽을 수 있는지 본다. 운영자 한 사람의 `roles/owner` 한 줄만 나와야 한다(이메일은 세션에 붙이지 않는다). 다른 줄이 있으면 멈춘다.

   ```sh
   P=$(terraform output -raw cloud_sql_instance_connection_name | cut -d: -f1)
   gcloud projects get-iam-policy "$P" --flatten='bindings[].members' --format='value(bindings.role,bindings.members)' | grep -E 'roles/(owner|secretmanager)'
   ```
2. **값 모으기(운영자, 콘솔).** 새 비밀번호를 만들지 않고 지금 값을 복사한다. 예외는 Google 로그인 비밀 하나다: 기존 클라이언트에 비밀을 **더한다**(옛 비밀은 9 까지 지우거나 끄지 않는다).

   | 이름 | 어디서 |
   |---|---|
   | `GOOGLE_CLIENT_ID` | Google Cloud 콘솔 → 앱 로그인용 OAuth 웹 클라이언트 → 클라이언트 ID |
   | `GOOGLE_CLIENT_SECRET` | 같은 화면 → 비밀 추가(만들 때 한 번만 보인다) |
   | `GOOGLE_MAPS_SERVER_KEY` | 지도 프로젝트 → 사용자 인증 정보 → **Maps Platform API Key**(시험 서버 키 `trip-planner-staging-server` 가 아니다) |
   | `KAKAO_REST_API_KEY` | 카카오 디벨로퍼스 → 앱 → 플랫폼 키 → REST API 키 |
   | `NAVER_SEARCH_CLIENT_ID`, `NAVER_SEARCH_CLIENT_SECRET` | NAVER Cloud 콘솔 → API HUB 의 애플리케이션 → 인증 정보 |
   | `DATA_GO_KR_SERVICE_KEY` | 공공데이터포털 → 마이페이지 → 인증키 |
   | `OPERATOR_EMAIL` | 운영자 화면에 로그인하는 Google 계정의 이메일 |

3. **셸에 넣기.** 이름이 하나씩 나오면 붙여 넣고 Enter. 글자는 보이지 않고 길이만 나온다. 명령 기록에도 값이 남지 않는다. 3~5 는 같은 셸에서 한다.

   ```sh
   ask() { local v; read -rsp "$1: " v; echo; v=$(printf %s "$v" | tr -d '[:space:]'); printf -v "$1" %s "$v"; echo "  길이 ${#v}"; }
   for n in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_MAPS_SERVER_KEY KAKAO_REST_API_KEY NAVER_SEARCH_CLIENT_ID NAVER_SEARCH_CLIENT_SECRET DATA_GO_KR_SERVICE_KEY OPERATOR_EMAIL; do ask "$n"; done
   ```

4. **보관함에 넣기 전에 시험.** 넣은 뒤 고치면 판 번호가 2 가 되어 코드도 고쳐야 한다. 값은 화면에 나오지 않는다. 틀린 것만 `ask <이름>` 으로 다시 넣고 다시 시험한다.

   ```sh
   echo "카카오 $(curl -s -o /dev/null -w '%{http_code}' -G https://dapi.kakao.com/v2/local/search/keyword.json --data-urlencode 'query=서울역' -H "Authorization: KakaoAK $KAKAO_REST_API_KEY")"
   echo "네이버 $(curl -s -o /dev/null -w '%{http_code}' -G https://naverapihub.apigw.ntruss.com/search/v1/local --data-urlencode 'query=서울역' -d display=1 -H "X-NCP-APIGW-API-KEY-ID: $NAVER_SEARCH_CLIENT_ID" -H "X-NCP-APIGW-API-KEY: $NAVER_SEARCH_CLIENT_SECRET")"
   echo "지도 $(curl -s -o /dev/null -w '%{http_code}' https://places.googleapis.com/v1/places:searchText -H 'Content-Type: application/json' -H "X-Goog-Api-Key: $GOOGLE_MAPS_SERVER_KEY" -H 'X-Goog-FieldMask: places.id' -d '{"textQuery":"Seoul Station"}')"
   K=$(python3 -c 'import sys,urllib.parse; print(urllib.parse.unquote(sys.argv[1]))' "$DATA_GO_KR_SERVICE_KEY")
   echo "공휴일 $(curl -s -G https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo --data-urlencode "serviceKey=$K" -d solYear=2027 -d _type=json | grep -o '"resultCode":"[0-9]*"')"; unset K
   echo "로그인 $(curl -s https://oauth2.googleapis.com/token -d grant_type=authorization_code -d code=x --data-urlencode 'redirect_uri=https://trip-planner-beta-pink.vercel.app/api/auth/callback/google' --data-urlencode "client_id=$GOOGLE_CLIENT_ID" --data-urlencode "client_secret=$GOOGLE_CLIENT_SECRET" | grep -o '"error": *"[a-z_]*"')"
   ```

   예상: 카카오·네이버·지도 `200`, 공휴일 `"resultCode":"00"`, 로그인 `invalid_grant`(가짜 로그인 코드를 보냈으니 코드만 틀렸다는 뜻이다. `invalid_client` 면 ID 나 비밀이 틀렸다. 막 만든 비밀이면 몇 분 뒤 다시 해 본다). `OPERATOR_EMAIL` 은 시험할 수 없어 7 에서 본다.
5. **보관함에 넣기.** 셋(`BETTER_AUTH_SECRET`·`CRON_SECRET`·`STATS_API_KEY`)은 여기서 새로 만든다. 한 번만 돌린다(다시 돌리면 판이 하나 더 생긴다).

   ```sh
   P=$(cd ~/Trip-Planner/infra && terraform output -raw cloud_sql_instance_connection_name | cut -d: -f1)
   put() { printf %s "$2" | gcloud secrets versions add "vercel-production-$1" --project="$P" --data-file=- 2>&1 | grep -oE 'version \[[0-9]+\]|ERROR.*' | sed "s/^/$1 /"; }
   for n in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_MAPS_SERVER_KEY KAKAO_REST_API_KEY NAVER_SEARCH_CLIENT_ID NAVER_SEARCH_CLIENT_SECRET DATA_GO_KR_SERVICE_KEY OPERATOR_EMAIL; do [ -n "${!n}" ] && put "$n" "${!n}" || echo "$n 비어 있음"; done
   for n in BETTER_AUTH_SECRET CRON_SECRET STATS_API_KEY; do put "$n" "$(openssl rand -hex 32)"; done
   unset GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_MAPS_SERVER_KEY KAKAO_REST_API_KEY NAVER_SEARCH_CLIENT_ID NAVER_SEARCH_CLIENT_SECRET DATA_GO_KR_SERVICE_KEY OPERATOR_EMAIL
   ```

   열한 줄 모두 `version [1]` 이어야 한다. 아니면 멈추고 세션에 붙인다.
6. **`infra/vercel/` 적용.** 위 '프로덕션 Vercel 설정' 1·2·4 대로(값 파일은 이미 있다). 예상은 `Plan: 11 to import, 0 to add, 11 to change, 0 to destroy`, 바뀌는 줄은 `update vercel_project_environment_variable.secret[…] [value_wo_version]` 11개뿐이다. 앞서 관리하던 줄은 모두 `no-op`. 세션 확인 뒤 apply, 이어서 plan 이 `No changes.` 인지 본다.
7. **바로 프로덕션을 Redeploy** 하고 확인한다: 로그아웃돼 있는지, Google 로그인, 해외 여행·국내 여행의 장소 찾기, 달력의 공휴일, 운영자 계정의 `/operator`, 다음 매시 17분 뒤 정리 기록이 새로 찍히는지(8 을 한 뒤 세션이 통계 주소로 본다). 틀렸으면 앞 배포로 Instant Rollback 한다(앞 배포는 옛 값을 품는다).
8. **통계 열쇠 바꾸기.** 클라우드 세션 환경의 네트워크 시크릿(프로덕션 도메인, `x-stats-key`)을 새 값으로 바꾼다. 값 보기: `gcloud secrets versions access 1 --secret=vercel-production-STATS_API_KEY --project="$P"; echo`(붙인 뒤 `clear`). 바꾸기 전에는 통계 조회와 정리 감시가 실패한다.
9. 다 되면 옛 Google 로그인 비밀을 **끈다**(콘솔에서 사용 중지, 며칠 뒤 삭제). 그 뒤로는 7 의 앞 배포로 되돌리면 로그인이 되지 않는다.
10. Vercel 토큰을 지우고, 세션이 `docs/access-rights.md` 에 줄을 더한다.

### 비밀 바꾸기

1. 보관함에 새 판을 넣는다('처음 설정' 1 의 첫 블록과 4 의 `ask`·`put` 으로 그 이름 하나만. 가능하면 위 '비밀 11개를…' 의 4 로 먼저 시험). 나온 판 번호를 적어 둔다.
2. 번호를 올리는 PR. `infra/vercel/secrets.tf` 의 `secret_versions`, 카카오·네이버 둘·공공데이터는 `infra/staging/secrets.tf` 도 **같은 PR 에서** 함께 올린다(다르면 CI 가 실패한다). 시험 서버에만 있는 둘(`vercel-staging-*`)은 `infra/staging/` 만. **보관함만 바꾸면 Vercel 은 그대로다.**
3. `dev` 머지 → 시험 서버 적용, 출시 → 프로덕션 적용('Actions 로 적용하기' 의 승인 ①·②). 요약에는 그 이름의 줄만 나온다.
4. Redeploy 하고 그 기능을 써 본다. `STATS_API_KEY` 면 세션 환경의 네트워크 시크릿도 함께 바꾼다. `BETTER_AUTH_SECRET` 이면 회원이 모두 로그아웃된다.
5. **두 곳 모두** 새 값이 도는 것을 본 뒤 옛 판을 없앤다: `gcloud secrets versions destroy <옛 번호> --secret=<보관함 이름> --project="$P"`. 먼저 없애면 아직 옛 번호를 읽는 쪽의 plan 이 모두 멈춘다. 끄기(disable)만 하면 요금이 계속 든다.

`secrets.tf` 두 파일은 판 번호 말고는 고정돼 있다(#300, 비밀을 공개 기록에 흘리는 코드를 막는다). 비밀을 더하거나 빼는 등 다른 곳을 고치면 `.github/scripts/terraform-code.mjs` 의 `pins` 와 `infra/actions/environments.tf` 의 목록도 함께 고치고(사람 확인 PR), 운영자가 `infra/`(새 보관함)와 `infra/actions/` 를 먼저 적용한다.

시험 서버의 `BETTER_AUTH_SECRET` 은 보관함에 없고 새로 만드는 값이다. 바꾸려면 `infra/staging/secrets.tf` 의 `better_auth_secret_version` 을 올린다(시험 계정이 로그아웃될 뿐이다).

값이 비었거나 앞뒤에 공백·줄바꿈이 있거나 없는 번호를 적으면 plan 이 멈춘다. 급하게 막아야 할 때(열쇠가 새었을 때)는 그 열쇠를 발급한 콘솔에서 먼저 끊고 이 순서를 따른다.

## 외부 호출 횟수 제한 (운영자, 콘솔, #332)

설계 `docs/superpowers/specs/2026-12-23-external-call-limit-design.md`. 앱은 카카오·네이버·Google 을 부르기 전에 Vercel 방화벽에 회원별 횟수를 묻는다. 규칙은 Terraform 에 없고 아래 화면에만 있다.

**규칙 만들기 (Vercel, 2026-12-23 에 만듦. 지워졌을 때만 다시).** 프로젝트 → 왼쪽 **Firewall** → 오른쪽 위 **⋯** → **Configure** → **Add New...** → **Rule**(맨 위 문장 칸과 **Generate Rule** 은 쓰지 않는다). 두 번 한다:

| 칸 | 규칙 1 | 규칙 2 |
|---|---|---|
| 이름 | `external-search` | `external-route` |
| If | `@vercel/firewall`, 오른쪽 칸(with rate limit ID)에 `external-search` | `@vercel/firewall`, 오른쪽 칸에 `external-route` |
| Then | Rate Limit (Fixed Window) | Rate Limit (Fixed Window) |
| Time Window | 10분(600초) | 10분(600초) |
| Request Limit | 120 | 60 |
| 세는 기준(key) | 기본값(IP) 그대로 — 앱이 회원별 값으로 바꿔 센다 | 같음 |
| 넘었을 때 | 기본값 Too Many Requests (429) 그대로 | 같음 |

**Save Rule** → **Review Changes** → **Publish**. 처음에는 요금 안내(Rate Limiting Pricing)가 뜬다: 서울은 허용된 요청 100만 건당 $0.65. 넘었을 때를 **Deny**(403)로 바꾸면 앱이 막지 않고 통과시키며 오류 알림을 울린다(429 만 막는다).

- **상한 바꾸기·풀기**: 같은 규칙의 Request Limit 을 고치고 Publish. 배포가 필요 없다. 규칙을 지우거나 ID 를 바꾸지 않는다(통과는 되지만 오류 알림이 계속 울린다).
- **로그**: `[limit] <ID> 상한을 넘어 막음`(경고), `확인 실패, 통과 TimeoutError`(경고, 1초 안에 답이 없음), `확인 실패, 통과 not-found`(오류, 규칙 없음)·`blocked`·그 밖(오류).
- **제대로 세는지 보기**: 장소를 한 번 검색 → Vercel **Logs** 에서 `kakao-places` 줄 → **Compute** 탭 → External APIs 의 `…/rate-limit-api/external-search` 가 204(통과) 또는 429(막음)면 정상(2026-12-23 프로덕션 204, 32ms). 처음 한 번이 느린 것은 DB 인증·연결이다(같은 화면의 `oidc.vercel.com`~`sqladmin.googleapis.com`).
- 시험 서버도 같은 규칙을 쓴다. Vercel 로그인 보호 뒤에 있어, 시험하는 사람의 Vercel 로그인 쿠키로 묻는다. 그 쿠키 없이 들어온 요청은 세지 못하고 통과하며 `확인 실패, 통과 HTTP 302` 가 남는다.

**Google 하루 상한 (Google Cloud 콘솔, 지도 프로젝트. DB 프로젝트가 아니다).** Google 비용을 확실히 막는 것은 하루 할당량뿐이다(예산 알림은 막지 않는다). 2026-12-23 운영자가 네 줄을 낮췄다:

| API | 줄 이름 | 기본값 | 지금 |
|---|---|---|---|
| Places API (New) | `GetPlaceRequest per day` | 125,000 | 3,000 |
| Places API (New) | `AutocompletePlacesRequest per day` | 175,000 | 3,000 |
| Routes API | `Directions - ComputeRoutes per request quota per day` | 무제한 | 3,000 |
| Geocoding API | `v4 GeocodeLocation requests per day` | 무제한 | 3,000 |

- **바꾸기**: [할당량 화면](https://console.cloud.google.com/project/_/google/maps-apis/quotas)에서 API 를 고르고 필터에 `per day` → 줄의 체크박스 → **수정** → 새 값 → **요청 제출**. **할당량 조정자**는 켜지 않는다(사용량에 따라 상한을 저절로 올린다).
- 상한에 닿으면 그 API 만 태평양 시간 자정(한국 오후 4~5시)까지 실패한다. 사용량은 [Metrics 화면](https://console.cloud.google.com/project/_/google/maps-apis/metrics)에서 본다. 바꿀 때 본 합계(최근 30일 기준): Geocoding 7,148, Places 3,587, Routes 1,314.
- 지역 표·경계 표 스크립트(`scripts/region-table/`·`scripts/region-geo/`)를 다시 돌릴 때는 Geocoding 을 한꺼번에 많이 불러 걸릴 수 있다. 그날만 올리고 되돌린다.
- 2027-01-02 까지는 3,000 아래로 낮추지 않는다(부산 여행).

## 시험 서버·GitHub 흐름 (#292)

설계 `docs/superpowers/specs/2026-12-18-staging-server-design.md`(§6 Terraform, §7 DB SQL, §9 순서, §10 세션). `dev` 에 머지된 코드가 시험 서버(Vercel 사용자 지정 환경 `staging`, 같은 Cloud SQL 의 `trip_planner_staging`)에 배포되고, 출시 PR(`dev`→`main`)을 사람이 승인해야(#203, 아래 '사람 승인 버튼') 프로덕션에 나간다.

Terraform 루트는 다섯이다. 상태는 같은 버킷, prefix 만 다르다(각 폴더의 `backend.hcl.example`). 한 루트의 plan 이 다른 루트를 바꾸지 못한다.

| 루트 | 무엇 | prefix |
|---|---|---|
| `infra/` | 프로덕션 GCP(위). 이번에는 접속기록 필터 한 곳만 | `trip-planner` |
| `infra/staging/` | 시험 DB·시험 서비스 계정·WIF provider `vercel-staging`·시험 브라우저 키(지도 프로젝트), Vercel 시험 환경·환경 변수(고정 주소는 뺐다, 아래 '시험 주소') | `staging` |
| `infra/github/` | 저장소 병합 설정, `main`·`dev` 규칙, `dev` 브랜치·기본 브랜치, 승인 버튼의 Environment 둘(#203), 옛 `human-approved` 라벨(쓰지 않음) | `github` |
| `infra/vercel/` | 프로덕션 Vercel 프로젝트 설정·환경 변수(비밀 빼고)·오류 알림 모니터, 프로덕션 지도 브라우저 키(위 '프로덕션 Vercel 설정') | `vercel` |
| `infra/actions/` | Actions 의 승인 규칙(Environment 넷), GCP 신원 넷, Vercel 정책 넷(위 'Actions 로 적용하기') | `actions` |

비밀 값은 상태·plan·저장소에 남지 않는다: Vercel 비밀 환경 변수는 쓰기 전용 인자(`value_wo` + `value_wo_version`), 값은 보관함에서 ephemeral 로 읽고, 시험 서버의 `BETTER_AUTH_SECRET` 은 ephemeral `random_password`. 시험 **서버** 지도 키와 Vercel 보호 우회 값은 Terraform 밖에서 만든다(아래 표).

### 적용 순서 (운영자, Cloud Shell, 설계 §9-2)

2026-12-21 에 끝났다. 아래는 그때 한 순서다(비밀 입력만 #300 에 맞게 고쳤다). 시험 서버 설정을 바꿀 때는 'Actions 로 적용하기' 를 따른다.

그때는 PR 브랜치에서 했다: `cd ~/Trip-Planner && git fetch && git checkout <PR 브랜치> && git pull`. 각 plan 요약을 세션에 붙이고, 세션 확인 뒤 apply 한다.

1. **`infra/` — 접속기록 필터.** 시험 루트보다 **먼저** 적용한다(시험 계정이 먼저 생기면 콜드 스타트마다 붙는 기록이 잠근 `access-log` 버킷에 쌓인다). 위 '적용' 4·5 그대로. 예상: `update google_logging_project_sink.access_log` 하나.
2. **지도 프로젝트 — 시험 서버 키(콘솔).** 콘솔 프로젝트 선택기를 지도 프로젝트로 → API 및 서비스 → 사용자 인증 정보 → API 키 만들기 → 이름 `trip-planner-staging-server`, 애플리케이션 제한: **없음**(Vercel 서버 함수는 나가는 IP 가 고정되지 않고, 웹사이트(Referer) 제한은 서버 호출에 걸리지 않는다), API 제한: Routes API·Places API (New)·Geocoding API. 같은 프로젝트에서 **API Keys API 도 미리 켠다**(3 의 브라우저 키를 Terraform 이 만든다): `gcloud services enable apikeys.googleapis.com --project=<지도 프로젝트 ID>`. 키 값은 비밀번호 관리자에만 둔다(3 에서 넣는다). 리뷰 전 코드가 잘못 반복 호출하면 이 키만 지워 끊는다.
3. **`infra/staging/`.**

   ```sh
   cd ~/Trip-Planner/infra/staging
   cp terraform.tfvars.example terraform.tfvars && cloudshell edit terraform.tfvars
   cp backend.hcl.example backend.hcl && cloudshell edit backend.hcl   # 프로덕션과 같은 상태 버킷
   ```

   Vercel 프로젝트 ID·팀 ID 는 Vercel 프로젝트 Settings → General 과 팀 Settings 에 있다. 시험 주소는 비어 있는 `*.vercel.app` 이름으로 정한다. `trip-planner-staging.vercel.app` 은 이미 다른 팀이 써서 거절됐다(`owned-on-other-team`, 2026-12-21). apply 전에 Vercel 화면에서 이름이 비어 있는지 보고, 붙일 때 거절되면 이름을 바꿔 plan 부터 다시 한다.

   Vercel 적용용 토큰: Vercel Account Settings → Tokens, 범위는 **팀**(프로젝트 하나로 좁힌 토큰은 팀을 읽지 못해 plan 이 `team_unauthorized` 로 멈춘다), 만료는 가장 짧게(1일). **팀 전체 토큰이라 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠다**(권한 기록 `docs/access-rights.md`). 적용이 끝나면 바로 지운다.

   비밀은 넣지 않는다: 보관함에서 읽는다(`infra/staging/secrets.tf`, 값 넣기는 'Actions 로 적용하기' 의 '처음 설정' 4. 시험 비밀번호는 `openssl rand -hex 24` 로 만들어 비밀번호 관리자에도 둔다. 32자 이상이어야 앱이 시험 계정 로그인을 연다).

   ```sh
   read -rsp 'Vercel 토큰: ' VERCEL_API_TOKEN; echo; export VERCEL_API_TOKEN

   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.out
   terraform show -json plan.out | jq -r '.resource_changes[] | "\(.change.actions | join(",")) \(.address)"'
   ```

   예상(`delete`·`update` 0, 모두 `create`): `google_sql_database.staging`, `google_service_account.staging`, `google_project_iam_member.staging["roles/cloudsql.client"]`·`["roles/cloudsql.instanceUser"]`, `google_sql_user.staging`, `google_iam_workload_identity_pool_provider.vercel_staging`, `google_service_account_iam_member.staging_wif`, `google_apikeys_key.staging_browser`, `vercel_custom_environment.staging`, `vercel_project_environment_variable.public[…]` 11개, `vercel_project_environment_variable.secret[…]` 7개. 프로덕션 자원(인스턴스·WIF 풀·Vercel 프로젝트)은 `data` 로 읽기만 해 목록에 없다.

   세션 확인 뒤 `terraform apply plan.out`. plan·apply 중 `API Keys API has not been used in project …` 가 나오면 지도 프로젝트에서 `gcloud services enable apikeys.googleapis.com --project=<지도 프로젝트 ID>` 뒤 plan 부터 다시 한다. apply 가 중간에 멈춘 뒤 다시 할 때 브라우저 키에서 `Resource already exists` 가 나오면 키는 만들어졌는데 상태에 안 남은 것이니, 새로 만들지 말고 `terraform import google_apikeys_key.staging_browser projects/<지도 프로젝트 ID>/locations/global/keys/trip-planner-staging-browser` 로 가져온 뒤 plan 부터 다시 한다. 끝나면 `unset VERCEL_API_TOKEN` 하고 Vercel 토큰을 지운다.

   이어서 아래 '시험 주소' 대로 주소를 붙인다.

   적용 뒤 확인(운영자, Vercel 대시보드 → 프로젝트 → Settings → Environment Variables·Domains. CLI 로는 `vercel env list --environment staging`): ① 이 루트가 만든 열여덟 변수가 모두 `staging` 환경에만 있고 Production·Preview 에는 없다 ② Preview 에만 있는 변수(예: `GOOGLE_CLIENT_ID`)가 `staging` 에 보이지 않는다 — 보이면 Preview 전체에 건 변수가 시험 서버에도 들어간 것이니 세션에 알린다(Google 로그인 키가 시험 서버에 들어가면 진짜 사람 계정이 생길 수 있다) ③ 시험 주소가 Domains 에서 `staging` 환경에 붙어 있고 Production 이 아니다.

   첫 배포 뒤 시험 서버에서 **해외 장소를 하나 넣어** 서버 키를 확인한다. '장소를 찾지 못했어요' 이고 Vercel 로그(Logs → Environment **Preview** — 사용자 지정 환경은 Preview 로 묶여 보인다 → `[places]`)가 `400 INVALID_ARGUMENT` 면 키 문자열이 틀렸다(2026-12-21 실제로 그랬다). 위 '비밀 바꾸기' 로 바꾼다.

   나중에: 바꾸는 일은 'Actions 로 적용하기' 를 따른다. 꺼 둔 기능을 시험 서버에서 켜는 `<이름>_DEV=1` 은 `vercel.tf` 의 `public_env` 에 더한다.
4. **`infra/github/`.** 적용용 GitHub 토큰: Settings → Developer settings → Fine-grained tokens, 저장소 `pdw96/Trip-Planner` 하나, 만료 1일, 권한 Administration·Contents·Issues 읽기·쓰기. 코드 저장소 설정이라 권한 기록 대상이 아니다.

   ```sh
   cd ~/Trip-Planner/infra/github
   cp backend.hcl.example backend.hcl && cloudshell edit backend.hcl
   read -rsp 'GitHub 토큰: ' GITHUB_TOKEN; echo; export GITHUB_TOKEN
   terraform init -backend-config=backend.hcl
   terraform plan -out=plan.out
   # 자원마다 바뀌는 칸 이름. 이 루트에는 비밀이 없어 `terraform show -no-color plan.out` 전체를 세션에 붙여도 된다.
   terraform show -json plan.out | jq -r '.resource_changes[] | . as $r | "\($r.change.actions | join(",")) \($r.address)\(if $r.change.importing then " (가져옴)" else "" end) \(if ($r.change.before != null and $r.change.after != null) then ([$r.change.after | to_entries[] | select(.value != $r.change.before[.key]) | .key] | join(",")) else "" end)"'
   ```

   먼저 **가져온 자원의 다른 칸이 바뀌지 않는지** 본다. 예상:
   - `update github_repository.this (가져옴) allow_merge_commit` — 이것 하나만. `security_and_analysis`·`topics` 등 다른 칸이 보이면 apply 하지 말고 세션에 붙인다(코드를 지금 값에 맞춘다).
   - `update github_repository_ruleset.main (가져옴) conditions,rules` — `conditions` 는 `~DEFAULT_BRANCH` → `refs/heads/main`, `rules` 는 `allowed_merge_methods` 가 `merge` 하나로. 그 밖의 규칙(삭제·강제 push 금지, 필수 검사 둘)이 빠지거나 `bypass_actors` 가 생기면 멈춘다.
   - `no-op github_issue_label.human_approved (가져옴)`
   - `create github_branch.dev`, `create github_repository_ruleset.dev`, `create github_branch_default.this`

   세션 확인 뒤 `terraform apply plan.out`. 순서는 코드가 정한다: `dev` 브랜치 → 규칙 둘(`main` 조건 바꿈, `dev` 규칙) → 기본 브랜치 `dev`. 기본 브랜치가 먼저 바뀌면 옛 `main` 규칙(`~DEFAULT_BRANCH`)이 `dev` 로 옮겨 가 `main` 이 보호 없이 남기 때문이다. `main` 규칙의 칸 `require_extra_approval_for_unattributed_changes`(켜짐)는 provider 에 없다. 2026-12-21 적용 뒤에도 켜진 그대로였다(아래 확인).

   확인(세션이 읽기로 본다): `gh api repos/pdw96/Trip-Planner/rulesets/27488852 --jq .conditions` 가 `refs/heads/main`, `gh api repos/pdw96/Trip-Planner --jq .default_branch` 가 `dev`. 이어서 `terraform plan` 이 `No changes.` 인지 본다.

   Vercel 프로덕션 브랜치도 본다(운영자): Vercel → 프로젝트 → Settings → Environments → Production 의 브랜치 추적(Branch Tracking)이 그대로 `main` 인지. 기본 브랜치를 `dev` 로 바꾼 뒤라 `dev` 로 보이면 `dev` 머지가 바로 프로덕션에 나가니, **곧바로 `main` 으로 되돌리고** 세션에 알린다. 세션도 Vercel MCP 의 `get_project`(읽기 전용)로 `link.productionBranch` 가 `main` 인지 볼 수 있다.

   PR 규칙 칸도 본다: `gh api repos/pdw96/Trip-Planner/rulesets/27488852 --jq '.rules[]|select(.type=="pull_request").parameters'`. `require_extra_approval_for_unattributed_changes` 가 `true` 인지 본다(2026-12-21 첫 적용 뒤 `true` 그대로). provider 가 모르는 칸이라 plan 에 보이지 않으니, 뒤에 `main` 규칙을 바꾸는 적용이 있으면 이 확인을 다시 하고, `false` 면 콘솔(Settings → Rules → Rulesets → `main`)에서 켠다. 끝나면 `unset GITHUB_TOKEN` 하고 토큰을 지운다.

   `dev` 브랜치가 생기면 Vercel 이 그때의 `main` 코드를 시험 환경에 배포할 수 있다. 옛 코드는 미리보기에서 마이그레이션을 건너뛰고 Google 로그인 키도 없어 해가 없다. 시험 서버 확인은 이 PR 이 `dev` 에 머지된 뒤의 배포로 한다(설계 §9-4).
5. **DB 권한 SQL(아래 §7)**, 카카오 JS 도메인, 세션 환경 설정(아래 표).

### 시험 주소 (Terraform 밖, 2026-12-22 부터)

Actions 의 Vercel 신원으로 이 주소의 DNS 설정을 읽으면 "찾을 수 없음" 이 나와 `infra/staging/` 의 plan 이 모두 멈췄다. 권한이 없어서로 보이지만(Claude 짐작) Vercel 문서에서 확인하지 못했고, 도메인 읽기만 주는 명령도 찾지 못했다. 거의 바뀌지 않는 설정이라 권한을 넓히지 않고 관리에서 뺐다(사용자 결정, #300). 주소 자체는 Vercel 에 그대로 있다. **누가 Vercel 화면에서 주소를 바꿔도 Terraform 은 알려 주지 않는다.**

- 시험 환경을 새로 만들었으면 손으로 붙인다: Vercel → 프로젝트 → Settings → Environments → `staging` → 도메인 붙이기(Attach a Domain) → `infra/staging/terraform.tfvars` 의 `staging_domain` 과 같은 주소. 붙인 뒤 Settings → Domains 에서 Production 이 아니라 `staging` 인지 본다.
- 주소를 바꾸면 `staging_domain`(운영자 파일과 상태 버킷 `vars/staging.tfvars` 둘 다)과 카카오 JS 도메인도 함께 바꾼다.
- 상태에서 빼는 법(이미 했으면 필요 없다). **코드에서 지운 뒤 상태에 남은 채로 Cloud Shell 에서 apply 하면 주소가 정말 지워진다** — 상태에서 먼저 뺀다: `cd ~/Trip-Planner/infra/staging`, `terraform init -backend-config=backend.hcl`, `terraform state rm -dry-run vercel_project_domain.staging`(한 줄만 나오는지), 같은 명령을 `-dry-run` 없이.
- 다시 관리하려면 `vercel.tf` 에 `vercel_project_domain` 을 되살리고 Cloud Shell 에서 `terraform import vercel_project_domain.staging <Vercel 프로젝트 ID>/<시험 주소>`(1일짜리 Vercel 토큰). 먼저 Actions 의 신원이 읽을 수 있는지 확인한다. 아니면 다시 멈춘다.

### Terraform 밖 (사람이 콘솔에서만, 설계 §6.4)

| 할 일 | 왜 콘솔인가 |
|---|---|
| Vercel: 시험 주소를 `staging` 환경에 붙이기(위 '시험 주소') | Actions 의 신원이 읽지 못한다 |
| 카카오 디벨로퍼스: 앱 → 플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인에 `https://<시험 주소>`(카카오 문서 '앱 설정', 2026-12-21 확인) | provider·API 없음 |
| 지도 프로젝트: 시험 서버 키(Routes·Places (New)·Geocoding), 위 2 | Terraform 으로 만들면 키 값(`key_string`)이 상태에 남는다. 따로 두는 이유: 리뷰 전 코드의 잘못된 반복 호출을 그 키만 지워 끊으려고 |
| Cloud SQL Studio: DB 권한 SQL(아래 §7) | 소유자 바꾸기에 `postgres` 가 필요하고 그 비밀번호는 아무도 모르게 버려 둔다 |
| 적용용 토큰 만들기·지우기(Vercel, GitHub) | 토큰은 사람이 만든다 |
| 비밀 값을 보관함에 넣기 | 값 자체 |
| Actions 승인 ①·②, PR 승인 버튼(`human-approval`), 스위치 `TERRAFORM_ACTIONS` | 사람의 확인이다. 세션은 누르지 않는다 |
| 클라우드 세션 환경: 시험 주소 허용 호스트, 네트워크 시크릿(아래 '세션이 시험 서버를 여는 길') | claude.ai 설정 |
| Vercel 'Protection Bypass for Automation' 만들기(보호가 시험 주소를 막을 때만) | Terraform 자원은 있지만 값이 상태에 남는다 |

### §7 DB 권한 SQL (운영자, Cloud SQL Studio, 처음 한 번)

`infra/staging/` 적용 뒤, 이 PR 이 `dev` 에 머지되기(시험 빌드가 시험 DB 에 마이그레이션하기) 전에 한다. 위 'DB 초기 설정' 과 같은 `postgres` 무작위 비밀번호 재설정 절차로 한다. `<시험 사용자>` = `trip-planner-staging@<DB 프로젝트 ID>.iam`, `<운영자>` = `operator_email`, `<앱 사용자>` = `infra/` 출력 `cloud_sql_iam_user`. 시험 빌드가 시험 DB 를 비우고 다시 만들 때 `DROP SCHEMA public CASCADE` / `CREATE SCHEMA public AUTHORIZATION pg_database_owner` 를 하므로 **시험 사용자가 `trip_planner_staging` 과 그 `public` 스키마의 소유자여야 한다**(아니면 빌드가 `42501` 권한 오류로 멈춘다).

1. 콘솔 → Cloud SQL → 사용자 → `postgres` 비밀번호를 **무작위로 재설정**(어디에도 저장하지 않음).
2. Studio 에 `postgres` 로 **`trip_planner`** DB 에 접속해, 먼저 바꾸기 전 권한(psql `\l` 의 접근 권한 칸과 같은 것)을 남긴다. 결과의 `datacl` 칸을 세션에 붙인다(역할 이름뿐, 회원 데이터 없음 — 되돌릴 때 쓴다):

   ```sql
   SELECT datname, pg_get_userbyid(datdba) AS owner, datacl
   FROM pg_database WHERE datname IN ('trip_planner', 'trip_planner_staging');
   ```

3. 같은 접속에서 실행한다. **GRANT 가 먼저, REVOKE 가 나중**이다 — 순서를 틀리면 운영자·`postgres` 접속이 잠깐 끊긴다. Postgres 는 기본으로 PUBLIC 에 모든 DB 의 CONNECT 를 준다. 앱 사용자는 `trip_planner` 의 소유자라 그대로 붙는다. `cloudsqladmin` 은 진짜 superuser 라 영향이 없고, 세션 읽기 전용 계정은 DB 사용자가 아니다.

   ```sql
   -- 프로덕션 DB: 지킬 역할에 먼저 CONNECT 를 주고 PUBLIC 에서 거둔다.
   -- postgres 는 소유자가 아니라 앱 역할 멤버로 잠깐 들어가야 한다. 아니면 GRANT·REVOKE 가 경고만 내고
   -- 아무것도 하지 않는다(Studio 는 경고를 보여 주지 않는다 — 2026-12-21 첫 적용에서 겪음).
   GRANT "<앱 사용자>" TO postgres;
   GRANT CONNECT ON DATABASE trip_planner TO "<운영자>";
   GRANT CONNECT ON DATABASE trip_planner TO cloudsqlsuperuser;   -- postgres 가 속함(설정·복원 절차)
   REVOKE CONNECT ON DATABASE trip_planner FROM PUBLIC;
   REVOKE "<앱 사용자>" FROM postgres;

   -- 시험 DB: 소유자를 시험 사용자로(소유자를 넘기려면 postgres 가 그 역할의 멤버여야 한다)
   GRANT "<시험 사용자>" TO postgres;
   ALTER DATABASE trip_planner_staging OWNER TO "<시험 사용자>";
   GRANT CONNECT ON DATABASE trip_planner_staging TO cloudsqlsuperuser;
   REVOKE CONNECT ON DATABASE trip_planner_staging FROM PUBLIC;

   -- 시험 사용자 제한: 같은 db-f1-micro(연결 약 25개)라 리뷰 전 시험 코드가 연결을 새거나 긴 쿼리로 프로덕션을 멈추지 않게.
   -- pgaudit.log 는 두지 않는다(회원 데이터 없음).
   ALTER ROLE "<시험 사용자>" CONNECTION LIMIT 5;
   ALTER ROLE "<시험 사용자>" SET statement_timeout = '15s';
   ```

4. Studio 접속을 **`trip_planner_staging`** DB 로 바꿔(`postgres` 그대로) `public` 스키마 소유자를 넘기고, `postgres` 를 시험 역할에서 뺀다:

   ```sql
   ALTER SCHEMA public OWNER TO "<시험 사용자>";
   REVOKE "<시험 사용자>" FROM postgres;
   ```

5. `postgres` 비밀번호를 **다시 무작위로 재설정**해 버린다.
6. 확인: 운영자 IAM 사용자로 Studio 에서 `trip_planner` 에 접속되는지(`SELECT 1;`), 그리고 아래 결과(Studio 는 한 번에 한 결과만 보일 수 있어 하나씩 실행). 시험 사용자로 직접 접속해 보려면 서비스 계정 가장이 필요해 하지 않는다 — CONNECT 권한 표로 갈음하고, 시험 서버 첫 배포의 `migrate:` 줄이 시험 DB 접속 성공을 보인다.

   ```sql
   -- 이름을 손으로 넣지 않는다(틀린 이름은 오류로 전체가 멈춘다). 기대: 시험 사용자 prod=f·staging=t·5·{statement_timeout=15s},
   -- 운영자 prod=t, cloudsqlsuperuser prod=t, 앱 사용자 prod=t.
   SELECT r.rolname,
          has_database_privilege(r.rolname, 'trip_planner', 'CONNECT') AS prod,
          has_database_privilege(r.rolname, 'trip_planner_staging', 'CONNECT') AS staging,
          r.rolconnlimit, r.rolconfig
   FROM pg_roles r WHERE r.rolname LIKE '%@%' OR r.rolname = 'cloudsqlsuperuser' ORDER BY 1;
   SELECT datname, pg_get_userbyid(datdba) AS owner, datacl
   FROM pg_database WHERE datname IN ('trip_planner', 'trip_planner_staging');   -- datacl 에 '=c/'·'=Tc/' 처럼 PUBLIC 의 c 가 없어야 한다
   ```

되돌리기(`postgres` 로, 1·5 의 재설정 절차 안에서): `GRANT CONNECT ON DATABASE trip_planner TO PUBLIC;` — 운영자·`cloudsqlsuperuser` 의 명시 GRANT 는 남아도 해가 없다. 시험 사용자 제한은 `ALTER ROLE "<시험 사용자>" CONNECTION LIMIT -1; ALTER ROLE "<시험 사용자>" RESET statement_timeout;`. 시험 DB 자체는 `infra/staging/` 에서 지운다.

남는 것(받아들임): 시험 사용자도 역할 이름(운영자 이메일 포함)·DB 이름 목록은 본다(카탈로그). 회원 데이터는 아니다. 시험 역할의 `statement_timeout` 15초는 시험 빌드의 마이그레이션·잠금 대기에도 걸린다 — 긴 백필이나 시험 빌드 둘이 겹치면 시험 빌드가 실패할 수 있다(시험 서버만). `CONNECTION LIMIT 5` 에 런타임 풀 최대 2라, 시험 서버 인스턴스가 셋 이상 뜨면 연결이 거절될 수 있다.

### 적용 뒤 `docs/access-rights.md` 에 더할 것 (세션)

위 적용·§7 이 끝나면 이 PR 이 머지되기 전에 세션이 `docs/access-rights.md` 에 줄을 **더한다**(그 파일은 기록이라 있는 줄을 고치지 않는다). "변경 내역" 에는 실제로 적용한 날짜로 한 줄씩, "지금 권한" 표에는 새 줄을 더한다. 회원 데이터에 닿는 프로덕션 시스템의 권한이라 적는다(설계 §11).

- 시험 서비스 계정 `trip-planner-staging`: 프로덕션 Cloud SQL 인스턴스에 IAM DB 사용자로 접속(`cloudsql.client`·`cloudsql.instanceUser`). Vercel `staging` 환경 OIDC 의 새 Workload Identity provider `vercel-staging` 으로만 가장. DB 는 `trip_planner_staging` 만(DB·`public` 소유자, 회원 데이터 없음), `trip_planner` 에는 CONNECT 없음. 연결 5개·`statement_timeout` 15초.
- PUBLIC CONNECT 회수: 운영자 IAM 사용자와 `cloudsqlsuperuser` 에 `trip_planner` CONNECT 를 **먼저** 명시 GRANT 한 뒤 `trip_planner`·`trip_planner_staging` 의 PUBLIC CONNECT 를 거둠. 바꾸기 전 `datacl`(§7 의 2)을 함께 적는다.
- `access-log` 싱크(400일 잠금) 필터에서 시험 서비스 계정과, 시험 DB 사용자의 `trip_planner_staging` 접속을 뺌(시험 사용자가 `trip_planner` 에 붙으려 한 기록은 남는다) — 콜드 스타트마다 붙는 시험 계정 기록이 운영자 접속 검토를 가리지 않게. `infra/` 가 시험 루트보다 먼저 적용됐는지.
- 적용용 Vercel 토큰: 팀 전체 범위라 쓰는 동안 프로덕션 환경 변수·배포도 바꿀 수 있는 열쇠. 만든 날·지운 날(만료 1일).
- GitHub 적용 토큰은 코드 저장소 설정이라 적지 않는다.

### Vercel 보호가 시험 주소를 막는지 (첫 배포 뒤)

비로그인 브라우저(시크릿 창, Vercel 에 로그인하지 않은 휴대폰)로 `https://<시험 주소>` 를 연다. Vercel 로그인 화면이 나오면 보호가 막는 것이다 — 사용자는 한 번 Vercel 로그인하면 되고, 세션 확인에는 'Protection Bypass for Automation' 값이 네트워크 시크릿으로 필요하다(위 표). 앱 첫 화면(시험 비밀번호 양식)이 바로 나오면 막지 않는 것이다 — 32자 이상 무작위 비밀번호라 그대로도 안전하다(설계 §8.3). 결과를 이 줄 아래에 적는다.

- 결과(2026-12-21): 막는다 — 프로젝트 보호가 `all_except_custom_domains` 라 `*.vercel.app` 시험 주소에 Vercel 로그인 화면이 나온다. 사용자는 휴대폰에서 Vercel 로그인 한 번으로 쓰고, 세션은 시험 서버 화면을 열지 않기로 했다(사용자 결정 — 'Protection Bypass for Automation' 은 만들지 않음). 세션은 Vercel MCP 로 배포 READY·빌드 로그만 본다.

### 대시보드에서 환경 변수를 고칠 때

2026-12-21 시험 서버 키를 고치다 프로덕션 `GOOGLE_MAPS_SERVER_KEY` 줄을 고쳐 프로덕션 해외 장소 넣기·하루 동선·지역 채우기가 약 1시간 40분 멈췄다(출시 PR #301 본문). 같은 이름의 줄이 환경마다 따로 있다.

- Environment Variables 목록 위 환경 고르기로 **먼저 거른다**(`staging` 또는 Production). 시험 서버 줄은 설명이 "시험 서버(#292, infra/staging)…" 이고, 프로덕션 줄은 설명이 비어 있다. Edit 창에서 환경 체크를 바꾸지 않는다.
- 지도 키 이름(지도 프로젝트 → 사용자 인증 정보): 프로덕션 서버 키 = **Maps Platform API Key**(앱 제한 없음, API 3개), 프로덕션 브라우저 키 = "trip-planner 운영 브라우저"(HTTP 리퍼러 제한 — 서버 칸에 넣으면 403 `PERMISSION_DENIED`), 시험 서버 키 = `trip-planner-staging-server`, 시험 브라우저 키 = "Trip-Planner staging browser (#292)"(Terraform).
- `infra/vercel/` 이 관리하므로(2026-12-22 적용) 프로덕션 줄 가운데 연결 정보 8개(`DB_CONNECTION`, `CLOUD_SQL_*` 셋, `GCP_*` 둘, `MEMBER_ACCESS_BUCKET`, `BETTER_AUTH_URL`)와 `NEXT_PUBLIC_*` 셋을 대시보드에서 고치지 않는다(코드로 고친다). 비밀 11개도 위 '비밀 바꾸기' 로만 바꾼다. `staging` 줄도 `infra/staging/` 이 관리해 대시보드에서 고치지 않는다.
- 환경 변수는 새 배포부터 들어간다. Redeploy 는 고친 환경의 배포에서 누르고 창의 대상 환경을 본다(시험 서버 = 브랜치 `dev`, 환경 표시가 Production 이 아닌 것).
- 프로덕션이 깨졌으면 먼저 같은 커밋의 앞 프로덕션 배포로 Instant Rollback 한다(배포는 만들 때의 환경 변수를 품는다. 롤백 금지선 확인). **롤백 뒤에는 새 프로덕션 배포가 자동으로 올라가지 않는다** — 고친 뒤 Redeploy 한 배포를 Promote 해야 프로덕션이 바뀌고 롤백 상태도 풀린다. 어느 배포가 응답하는지는 프로덕션 주소의 캐시 안 되는 경로(없는 페이지)의 응답 안 `dpl_…` 로 본다.

### 세션이 시험 서버를 여는 길 (설계 §10)

**지금은 쓰지 않는다**(사용자 결정 2026-12-21, 위 '결과'). Vercel 로그인 보호가 먼저 막아 아래 명령은 로그인 화면으로 넘어간다. 결정을 바꾸면 ③ 이 필요하다.

세션 네트워크는 `*.vercel.app` 을 막는다. 사용자가 클라우드 환경 설정에서: ① 시험 주소를 허용 호스트에 ② 같은 호스트의 네트워크 시크릿으로 머리글 `x-staging-login-key`(시험 비밀번호 — 세션은 값을 보지 않는다) ③ 보호가 막으면 `x-vercel-protection-bypass` 도. 회원 데이터가 없어 권한 기록 대상이 아니다.

세션의 확인 명령(비밀번호 머리글은 네트워크 시크릿이 넣으므로 적지 않는다):

```sh
URL=https://<시험 주소>
curl -s -c jar -X POST "$URL/api/auth/staging-login" -H 'Content-Type: application/json' -d '{"account":"a"}'
curl -s -b jar "$URL/trips" -o /dev/null -w '%{http_code}\n'
```

- `Content-Type: application/json` 이 있어야 한다. 사람이 열쇠를 직접 줄 때는 `-H "x-staging-login-key: $KEY"` 를 더한다.
- 쿠키를 실은(`-b jar`) POST 를 다시 보낼 때는 `-H "Origin: $URL"` 도 준다. 없으면 Better Auth 가 `403 MISSING_OR_NULL_ORIGIN` 으로 거절한다. GET 화면은 Origin 이 필요 없다.
- 배포된 빌드(프로덕션 모드)에서는 세션 쿠키 이름에 `__Secure-` 접두어가 붙는다(`__Secure-better-auth.session_token`). 로컬 `next dev` 에서는 접두어가 없다.

### 사람 승인 버튼 처음 설정 (운영자, 한 번, #203)

설계 `docs/superpowers/specs/2026-12-22-human-gate-approval-design.md`. 머지에 필요한 사람 승인은 GitHub 의 Approve 버튼으로 받고, 통과 신호는 전용 GitHub 앱만 보낸다. **2026-12-23 모두 마쳤다.** 아래는 저장소나 앱을 새로 만들 때를 위해 남긴다.

**평소에 승인하는 법**: PR 의 검사 목록에서 `human-gate/main`(출시) 또는 `human-gate/dev` 옆 Details → **Review deployments** → `human-approval` 체크 → **Approve and deploy**. 잠시 뒤 노랑이 초록으로 바뀐다. 승인 화면은 배포라고 말하지만 이 버튼은 머지를 허락할 뿐이다(출시 PR 은 머지되면 프로덕션에 배포된다).

1. **세션이 쓰는 GitHub 연결의 권한 보기.** GitHub → 내 사진 → Settings → Applications.
   - Installed GitHub Apps 와 Authorized GitHub Apps 에서 Claude 쪽 앱을 하나씩 연다. 권한에 **Deployments 쓰기도 Administration 쓰기도 없어야 한다.** 있으면 세션이 승인하거나 규칙을 바꿀 수 있다.
   - Authorized OAuth Apps 에 `repo` 범위를 가진 Claude 쪽 앱이 없어야 한다.
   - 뒤에 Claude 쪽 앱이 새 권한을 요청하거나 새로 연결할 때도 허락하기 전에 이 셋을 먼저 본다.
2. **Environment 둘 만들기.** 위 '적용 순서' 4 의 명령을 그대로 한다. 토큰도 그것과 같고 권한에 **Actions 읽기**를 더한다(Environment 를 읽을 때 쓴다). plan 의 예상은 `create` 넷과 `update` 하나이고 `delete` 는 없다:
   - `github_repository_environment.human_approval`·`.human_gate_app`
   - `github_repository_environment_deployment_policy.human_approval`·`.human_gate_app`
   - `update github_repository_ruleset.dev rules` — `strict_required_status_checks_policy` 가 `false` → `true` 하나. `dev` 의 최신을 담은 PR 만 머지되게 한다.

   적용 뒤 저장소 Settings → Environments 에서 본다. 둘 다 Allow administrators to bypass 가 **꺼짐**, 브랜치는 `dev` 하나. Required reviewers 는 `human-approval` 에만 있고 나 한 사람이다. 세션은 `gh api repos/pdw96/Trip-Planner/rulesets/30108899 --jq '.rules[].parameters'` 로 `dev` 규칙의 다른 칸이 그대로인지 본다.
3. **가짜 열쇠로 시험.** Settings → Environments → `human-gate-app` → Add environment secret: 이름 `HUMAN_GATE_APP_KEY`, 값 `fake`. 세션에 알리면 작업 브랜치의 워크플로가 이 값을 읽지 못하는지 시험한다. **세션이 거절을 확인하기 전에는 진짜 열쇠를 넣지 않는다.**
4. **전용 앱 만들기.** 내 사진 → Settings → Developer settings → GitHub Apps → New GitHub App.
   - GitHub App name: `trip-planner-human-gate`(이미 쓰는 이름이면 뒤에 아무 글자나 붙인다). Homepage URL: 저장소 주소.
   - Webhook 의 **Active 를 끈다.**
   - Repository permissions → **Commit statuses: Read and write** 하나만. Metadata 는 저절로 읽기가 된다.
   - Where can this GitHub App be installed: **Only on this account** → Create GitHub App.
   - 만든 화면의 **App ID**(숫자)를 세션에 알려 준다. 비밀이 아니다. **Client ID** 는 다음 단계에서 쓴다.
   - 왼쪽 Install App → Install → **Only select repositories** → `Trip-Planner`. 열쇠를 먼저 만들라고 하면 5 를 한 뒤에 한다.
5. **진짜 열쇠 넣기.** 앱 설정(내 GitHub Apps → Edit) 왼쪽 메뉴의 **Credentials → Key pairs → New key** 로 `.pem` 파일을 받는다(2026-12 에 바뀐 화면. 예전에는 General 의 Private keys 였다). 텍스트 편집기로 열어 `-----BEGIN` 줄부터 `-----END` 줄까지 모두 복사한다.
   - `human-gate-app` 의 시크릿 `HUMAN_GATE_APP_KEY` 를 이 값으로 바꾼다.
   - 같은 화면의 Add environment variable: 이름 `HUMAN_GATE_APP_CLIENT_ID`, 값은 Client ID.
   - 받은 파일을 지우고 휴지통도 비운다. **열쇠를 채팅에 붙이지 않는다.**
6. **시험.** 시험 PR 로 승인·거절을 눌러 보고, 진짜 Dependabot PR 하나가 초록이 되는지 본다(2026-12-23 에는 스위치 변수 `HUMAN_GATE_APP` 으로 옛 라벨 방식 옆에서 돌려 보았다. 지금은 스위치가 없어 이 변수를 지워도 된다).
7. **규칙.** `infra/github/rulesets.tf` 의 필수 검사가 앱 번호(`human_gate_app_id`)를 가리키게 해 위 '적용 순서' 4 로 적용한다. 앱을 새로 만들면 번호가 바뀌니 이 값을 함께 고친다. 적용 뒤 세션은 두 규칙의 `require_extra_approval_for_unattributed_changes` 가 `true` 그대로인지 보고, 시험 PR 에서 Actions 로 가짜 통과 신호를 보내도 머지가 막히는지 본다(2026-12-23 확인).

- **열쇠 바꾸기**(새었거나 잃어버렸을 때): 앱 설정에서 새 열쇠를 만들어 5 처럼 넣고, 같은 화면(Credentials → Key pairs)에서 옛 열쇠를 지운다. 이 열쇠로는 통과 신호만 보낼 수 있고 회원 데이터·코드·배포에는 직접 닿지 않는다.
- **다시 묻게 하기**(잘못 거절했을 때): 그 PR 의 `human-gate` 실행 화면에서 Re-run jobs. PR 의 제목·본문만 고치면 돌지 않는다.
- **신호가 오지 않을 때**: 실행이 빨갛게 실패했으면 Re-run jobs. 앱 열쇠가 틀렸거나 지워졌으면 5 를 다시 한다. 그래도 안 되면 아래 비상 절차.

### 게이트에 대해 알아 둘 것

- `pull_request_target` 이라 게이트는 늘 **기본 브랜치 `dev`** 의 워크플로와 스크립트로 판정한다(`main` 으로 가는 PR 도). 게이트를 고친 PR 은 머지된 다음 PR 부터 효력이 있다.
- 비상 절차: 게이트가 고장 나 아무것도 못 낼 때(급한 수정 포함)는 **사용자가** GitHub → Settings → Rules → Rulesets → `main`(`dev` PR 이 막혔으면 `dev`) → Enforcement status 를 Disabled 로 잠시 바꿔 머지한 뒤 곧바로 Active 로 되돌린다. 되돌린 뒤 `infra/github/` 의 `terraform plan` 이 `No changes.` 인지 본다. 세션은 게이트·규칙을 고쳐 통과시키지 않는다.

## 지키는 것

- 인스턴스에 **승인된 네트워크를 더하지 않는다.** 공개 IP 는 있지만 승인된 네트워크가 없어 인터넷에서 바로 붙을 길이 없다(커넥터·Studio·Auth Proxy 만). 더하는 PR 은 리뷰에서 막는다.
- 읽기 전용 신원은 인스턴스 설정, 로그 설정, Admin Activity(`_Required`) 만 읽는다. `default-seoul`(#197 부터 postgres.log·Data Access 가 가는 곳)·`_Default` 와 접속기록 버킷은 읽지 못한다 — 오류 줄이나 운영자가 친 SQL 에 회원 값이 섞일 수 있어서다.
- 로그를 담는 버킷은 서울(`var.region`)에 만든다. `_Default` 싱크를 global 로 되돌리거나 다른 싱크가 global 버킷으로 보내게 하는 PR 은 리뷰에서 막는다(처리방침과 어긋난다, #197).

## 나중에 바꾸기

- 이 폴더(`infra/`)·`infra/github/`·`infra/actions/` 는 바꾸는 PR 을 세션이 올리고, 머지 뒤 운영자가 같은 순서(`plan` → 세션 검토 → `apply`)로 적용한다.
- 읽기 전용 계정에 MCP 도구를 더할 때는 `readonly_mcp_tools` 에 **읽기 도구만** 더하고, 쓰기 도구는 `.claude/settings.json` deny 에도 더한다.
