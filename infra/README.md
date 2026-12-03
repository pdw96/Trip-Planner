# infra — GCP 자원 (#146)

운영자 DB 접속기록(안전성 확보조치 기준 제8조)과 DB 서울 이전을 위한 GCP 자원. 설계 `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md` §5.6·§5.10·§5.11, 계획 Task 6.

- **적용은 운영자가 Cloud Shell 에서** 한다. 세션·CI 에는 GCP 자격이 없다(위험 경로 `infra/**`, PR 리뷰 + `human-approved`).
- 프로덕션을 가리키는 값(`terraform.tfvars`, `backend.hcl`)은 커밋하지 않는다. 출력값(연결 이름 등)도 저장소·세션에 붙이지 않는다.
- Terraform 이 비밀 값을 만들지 않는다: `root_password`·비밀번호 사용자·서비스 계정 키가 없다. 상태 파일에 비밀이 없다.

## 처음 한 번 (운영자, 콘솔)

1. GCP 프로젝트 만들기 → 크레딧이 들어가는 결제 계정에 연결.
2. Terraform 상태 버킷: 서울(`asia-northeast3`), 버전 관리 켬, 공개 접근 막음.
3. 세션용 읽기 전용 Google 계정(2단계 인증). 쓰지 않으려면 `readonly_email` 을 비운다.

## 적용 (운영자, Cloud Shell)

```sh
git clone https://github.com/pdw96/Trip-Planner && cd Trip-Planner/infra
gcloud config set project <GCP 프로젝트 ID>
# 새 프로젝트는 Terraform 이 다른 API 를 켜기 전에 이 셋이 먼저 켜져 있어야 한다.
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com iam.googleapis.com
cp terraform.tfvars.example terraform.tfvars   # 값 채우기, log_bucket_locked = false
cp backend.hcl.example backend.hcl             # 상태 버킷 이름
terraform init -backend-config=backend.hcl
terraform plan -out=plan.out
# 세션에는 plan 전체가 아니라 자원 주소와 동작만 붙여 준다(프로젝트 ID·이메일·결제 계정 같은 값이 빠지게).
terraform show -json plan.out | jq -r '.resource_changes[] | "\(.change.actions | join(",")) \(.address)"'
terraform apply plan.out
```

세션이 요약에서 보는 것: `delete` 0, 만들 자원 목록이 이 폴더와 같음. 값(edition·tier·지역·보관 기간)은 코드가 정하므로 저장소의 `*.tf` 로 검토한다.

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

1. 시험 두 가지:
   - 운영자 IAM 사용자로 Studio 에서 `SELECT count(*) FROM pg_tables;`
   - Cloud Shell: `gcloud auth print-access-token --impersonate-service-account=<출력 gcp_service_account_email>` (서비스 계정 가장 시험 — 운영자에게 Token Creator 가 없으면 거부돼도 거부 기록이 남는지 본다)
2. 로그 탐색기 → 범위를 `access-log` 버킷으로 → 둘 다 보이는지. 세션에는 **칸 이름만**(식별자·시각·IP·문장·종류가 어느 칸인지) 알려 준다.
3. `terraform.tfvars` 에 `log_bucket_locked = true` → `terraform apply`. **잠금은 되돌릴 수 없다.**

## 지키는 것

- 인스턴스에 **승인된 네트워크를 더하지 않는다.** 공개 IP 는 있지만 승인된 네트워크가 없어 인터넷에서 바로 붙을 길이 없다(커넥터·Studio·Auth Proxy 만). 더하는 PR 은 리뷰에서 막는다.
- 읽기 전용 신원은 인스턴스 설정, 로그 설정, Admin Activity(`_Required`) 만 읽는다. `_Default`(postgres.log·Data Access)와 접속기록 버킷은 읽지 못한다 — 오류 줄이나 운영자가 친 SQL 에 회원 값이 섞일 수 있어서다.

## 나중에 바꾸기

- 바꾸는 PR 을 세션이 올리고, 머지 뒤 운영자가 같은 순서(`plan` → 세션 검토 → `apply`)로 적용한다.
- `readonly_mcp_deny = true` 는 읽기 전용 신원 커넥터를 연결하고 거부 정책 속성 이름을 문서로 확인한 뒤 켠다(계획 Task 7).
