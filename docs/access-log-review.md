# 접속기록 점검 기준 (#146)

「개인정보의 안전성 확보조치 기준」 제8조②: 개인정보처리시스템의 접속기록이 위·변조, 도난, 분실되지 않도록 정기적으로 점검한다. 주기·방법·기준·사후조치를 여기 적는다(제4조① 단서로 내부 관리계획은 생략하지만 제8조②에는 예외가 없다). 설계 `docs/superpowers/specs/2026-12-02-access-log-seoul-db-design.md` §5.6.

- **대상**: 프로덕션 DB(Cloud SQL 서울)에 사람이 접속한 것과, 기록을 거치지 않고 데이터에 닿을 수 있는 소유자 조작(내보내기·복원·사용자·플래그·IAM·로그 설정 등). 회원 접속기록 버킷(Cloud Storage, #164)을 운영자가 읽은 것(Q4).
- **기록이 있는 곳**: GCP 프로젝트의 로그 버킷 `access-log`(서울, 400일, 잠금 — 보관 기간을 줄이거나 지울 수 없다), Admin Activity 는 `_Required`(400일, 끌 수 없음)에도. 앱(서비스 계정)의 접속은 사람 접속이 아니라 싱크에서 뺀다.
- **1인 운영**: 운영자가 점검 대상이자 점검자다. 안내서의 "별도 부서 점검"은 할 수 없다. 대신 세션(읽기 전용 커넥터)이 버킷 잠금·보관 기간과 Admin Activity 를 함께 본다. 세션은 접속기록 버킷의 내용(운영자가 친 SQL)은 읽지 못한다.
- 이 파일에는 내용(SQL 문장, IP, 이메일, 회원 정보)을 적지 않는다. 저장소가 공개다.

## 접속 규칙

- 운영자의 DB 접속은 **Cloud SQL Auth Proxy + psql**(Cloud Shell 또는 운영자 PC)로만 한다. Cloud SQL Studio 는 쓰지 않는다(2026-12-03 사용자 결정): Studio 로그인 기록(`cloudsql.instances.login`)에는 `requestMetadata.callerIp` 가 없어 접속지를 남기지 못한다. Studio 를 써야 했으면 점검 기록에 사유를 적는다.
- `gcloud sql connect` 는 쓰지 않는다(승인된 네트워크를 잠시 더한다).
- 기본 사용자 `postgres` 는 쓰지 않는다(비밀번호를 아무도 모름). 쓸 일이 생기면(`cloudsqlsuperuser` 가 필요한 설정) 콘솔에서 무작위로 재설정해 쓰고, 끝나면 다시 무작위로 재설정하고, 점검 기록에 사유를 적는다.
- 접속하면 같은 날 '접속 직후 점검'을 한 줄 남긴다(사유는 이슈 번호처럼 내용 없이).

## 필수 항목 5개

제2조제3호. 칸 이름은 전환 날(2026-12-04) 실제 기록으로 확인했다(런북 11단계).

| 항목 | 어디서 |
|---|---|
| 식별자 | pgAudit `protoPayload.request.user`(`SET ROLE` 뒤에도 접속한 사람으로 남는다 — 확인함), IAM 로그인·`connect` 의 `protoPayload.authenticationInfo.principalEmail`. 문장과 로그인은 `protoPayload.request.databaseSessionId` 로 잇는다 |
| 접속일시 | 각 항목의 `timestamp`(초 단위 이상) |
| 접속지 | `cloudsql.instances.connect`(Auth Proxy 가 접속 인증서를 받는 Admin API, Admin Activity — 접속기록 버킷과 `_Required` 둘 다)의 `protoPayload.requestMetadata.callerIp`. 같은 계정의 그 뒤 1시간 안 로그인과 잇는다(프록시가 인증서를 다시 써 `connect` 가 로그인보다 적다). `postgres.log` 의 `host=` 는 늘 `[local]`, IAM 로그인에는 `callerIp` 가 없다(Studio·Auth Proxy 모두) |
| 처리한 정보주체 | pgAudit `request.statement`(값은 남지 않는다: `pgaudit.log_parameter = off`. 직접 친 리터럴은 문장에 남는다) |
| 수행업무 | pgAudit `protoPayload.request.command`·`request.auditClass`(READ·WRITE·DDL 등), 로그인(`cloudsql.instances.login`, `postgres.log` 의 `connection authorized`)·로그아웃(`disconnection`) |

## 주기

- **매월 1회**(매월 첫 평일). 같은 날 Vercel → Observability → Alerts 에 두 모니터('서버 오류(5xx)'·'앱 오류')가 켜져 있고 Observability Plus 가 켜져 있는지도 본다(#263). 꺼져 있으면 '알림 없음 = 0건'이 성립하지 않으니 켜고, 그동안의 배포는 Logs 로 본다.
- **운영자가 DB 에 접속한 직후**(같은 날).
- 전환 날(런북 11단계)에 첫 점검.

## 방법

GCP 콘솔 → 로깅 → 로그 탐색기 → 범위 수정 → 로그 뷰 `access-log` / `_AllLogs`. 기간을 지난 점검 이후로 두고 아래 쿼리를 저장해 쓴다. 메서드 이름은 2026-12-03 의 실제 Admin Activity 로 맞췄다(`google.cloud.lien.v1.Liens.CreateLien`, `google.logging.v2.ConfigServiceV2.UpdateSink`, `cloudsql.instances.update` 등). 모르는 이름은 부분 일치(`:`)로 둔다.

**Q1. 운영자 DB 접속**(pgAudit 문장, IAM 로그인, 로그인·로그아웃):

```
protoPayload.methodName=("cloudsql.instances.query" OR "cloudsql.instances.login" OR "cloudsql.instances.connect")
OR (logName:"cloudsql.googleapis.com%2Fpostgres.log" AND textPayload:("connection authorized" OR "disconnection"))
```

항목이 많으면(복원·대량 작업은 수백 줄) 아래 '집계 스크립트' 로 본다.

**Q2. 소유자 조작**(pgAudit 를 거치지 않고 데이터에 닿거나 기록을 바꿀 수 있는 것):

```
protoPayload.methodName:("cloudsql.instances.export" OR "cloudsql.instances.import" OR "cloudsql.instances.clone"
  OR "cloudsql.instances.restoreBackup" OR "cloudsql.instances.update" OR "cloudsql.instances.patch"
  OR "cloudsql.users" OR "cloudsql.backupRuns" OR "SetIamPolicy" OR "CreateServiceAccountKey"
  OR "GenerateAccessToken" OR "ConfigServiceV2" OR "WorkloadIdentityPool")
```

**Q3. 기록 자체를 없앨 수 있는 것**(lien·프로젝트·버킷):

```
protoPayload.methodName:("DeleteLien" OR "DeleteProject" OR "DeleteBucket" OR "UpdateBucket" OR "DeleteSink" OR "UpdateSink" OR "CreateExclusion")
```

**Q4. 회원 접속기록 버킷 읽기**(#164, 운영자 적용 뒤부터). `<버킷>` 은 `<프로젝트 ID>-member-access`(Terraform 출력 `member_access_bucket`):

```
protoPayload.serviceName="storage.googleapis.com" AND resource.labels.bucket_name="<버킷>"
```

싱크는 이 버킷의 Storage 읽기(Data Access)만 받는다. 앱의 쓰기는 남지 않는다(DATA_WRITE 를 켜지 않음). 줄마다 실행자(`protoPayload.authenticationInfo.principalEmail`)·시각·메서드(`protoPayload.methodName`, 목록 보기·파일 받기)·파일 이름(`protoPayload.resourceName`, 회원 정보 없음)이 있다. 읽기 하나하나가 아래 중 하나와 맞아야 한다:

- 제공 대장의 한 요청(Google Drive 비공개 폴더, `docs/runbooks/member-access-requests.md` 5단계): '버킷을 읽은 시각' 칸과 받은 시간 폴더(파일 이름의 `access/<연>/<월>/<일>/<시>/`).
- 회원 본인의 열람 요구, 운영자 확인(공지일 0개·시행일 다음 날·시행 뒤 94일 확인, 같은 문서 6·7단계) — 점검 기록에 사유로 적어 둔 것.

읽은 폴더가 허가 범위(UTC 로 바꾼 시간 폴더)보다 넓으면 그 사유를 점검 기록에 적는다(예: 탈퇴 이메일 찾기는 `withdrawn/` 전체를 받는다).

**집계 스크립트**(Cloud Shell, 운영자 계정으로). 값(IP·이메일·문장)은 출력하지 않고 개수와 분류만 낸다 — 세션에 그대로 붙여도 된다. `T` 를 지난 점검 시각으로 바꾼다. 실행자는 Cloud Shell 의 현재 계정(`gcloud config get-value account`)과 정확히 같으면 `운영자`, 앱 서비스 계정이면 `앱역할`, 그 밖은 `다른계정`(기준 1 — 하나라도 있으면 이상). 조회가 실패하면 `!! 조회 실패` 가 나오고 그 항목은 0건으로 보지 않는다(인증 만료면 `gcloud auth login` 뒤 다시).

```sh
R="--bucket=access-log --location=asia-northeast3 --view=_AllLogs --freshness=40d --limit=5000"
T='timestamp>="2026-12-04T05:30:00Z"'
OP="$(gcloud config get-value account 2>/dev/null)"; [ -n "$OP" ] || echo "!! 현재 계정을 모름 — gcloud auth login 뒤 다시" >&2
q() { gcloud logging read "$T AND $1" $R --format="value($2)" > /tmp/al-q 2>/dev/null; rc=$?
  if [ $rc -ne 0 ]; then echo "!! 조회 실패(종료 코드 $rc) — 이 항목은 0건이 아니다. 인증·권한을 보고 다시" >&2; return 1; fi
  cat /tmp/al-q; [ "$(wc -l < /tmp/al-q)" -lt 5000 ] || echo "!! 5000줄에서 잘림 — T 를 좁혀 다시" >&2; }
who() { awk -v op="$(echo "$OP" | tr A-Z a-z)" '{ v=tolower($0); if (v=="") print "비어있음"; else if (op!="" && v==op) print "운영자"; else if (v ~ /^trip-planner-app@/) print "앱역할"; else print "다른계정" }' | sort | uniq -c; }
echo "로그인:"; q 'protoPayload.methodName="cloudsql.instances.login"' protoPayload.authenticationInfo.principalEmail | who
echo "connect(접속지):"; q 'protoPayload.methodName="cloudsql.instances.connect"' protoPayload.authenticationInfo.principalEmail | who
q 'protoPayload.methodName="cloudsql.instances.connect" AND protoPayload.requestMetadata.callerIp:*' timestamp > /dev/null && echo "  그중 callerIp 있음 $(wc -l < /tmp/al-q)건"
echo "문장 종류:"; q 'protoPayload.methodName="cloudsql.instances.query"' protoPayload.request.command | sort | uniq -c
echo "문장 실행자:"; q 'protoPayload.methodName="cloudsql.instances.query"' protoPayload.request.user | who
echo "회원 접속기록 버킷 읽기(Q4) 실행자:"; q 'protoPayload.serviceName="storage.googleapis.com"' protoPayload.authenticationInfo.principalEmail | who
echo "Q2·Q3 메서드:"; q 'protoPayload.methodName:("export" OR "import" OR "clone" OR "restoreBackup" OR "instances.update" OR "instances.patch" OR "cloudsql.users" OR "backupRuns" OR "SetIamPolicy" OR "CreateServiceAccountKey" OR "GenerateAccessToken" OR "ConfigServiceV2" OR "WorkloadIdentityPool" OR "Lien" OR "DeleteProject" OR "Bucket" OR "Sink" OR "Exclusion")' protoPayload.methodName | sort | uniq -c
```

**평소 모습**(이상이 아님): `GenerateAccessToken` 은 앱 서비스 계정(Vercel 빌드·함수가 Workload Identity 로 받는 토큰). 앱의 `connect`·로그인은 싱크에서 빠져 버킷에 없다(`_Required` 에는 `connect` 가 남는다). 사람의 `GenerateAccessToken`·서비스 계정 키는 이상(기준 6). Terraform 을 돌리는 GitHub Actions(#300, 처음 설정 뒤부터)도 평소 모습이다: 승인한 실행마다 서비스 계정 `terraform-{vercel,staging}-{plan,apply}` 의 `GenerateAccessToken`, 그 계정들의 `cloudsql.users.list` 같은 설정 읽기. 시각이 GitHub Actions `terraform` 실행과 맞아야 하고, 실행이 없는데 있으면 이상이다. 이 계정들의 Q1(접속·문장)과 Q2 의 쓰기는 이상이다.

세션(읽기 전용 커넥터)이 매월 함께 보는 것: 접속기록 버킷의 `locked = true`·보관 400일(`get_bucket`), `_Required` 의 Q2·Q3 (싱크가 바뀌어 접속기록 버킷에 안 들어온 것이 있는지 대조), 인스턴스 플래그(`pgaudit.log = none`, `pgaudit.log_parameter = off`, `log_connections`·`log_disconnections` on, `cloudsql.enable_pgaudit` on)와 승인된 네트워크 없음(`get_instance`).

Cloud SQL 사용자 조작(`cloudsql.users.*`: 생성·`postgres` 비밀번호 재설정 등)은 Admin Activity(`_Required`)가 아니라 Data Access 로 남고, 접속기록 버킷에 들어온다(2026-12-03 확인: 싱크 생성 뒤의 `update`·`get`·`list` 가 프로젝트 범위와 버킷에서 같았다). 세션 커넥터는 Data Access 를 읽지 못하니 이 항목은 운영자가 Q2 로 본다. 싱크가 생기기 전의 첫 Terraform 적용분(사용자 생성)은 global `_Default` 에만 있었고 버킷에는 없다 — 회원 데이터를 옮기기 전이다. #197 적용 뒤 `_Default` 보관을 1일로 줄여 약 8일 안에 지워진다(사용자 결정). 로그 탐색기에서 범위를 '프로젝트'로 두면 `default-seoul`(#197 전에는 `_Default`)과 `access-log` 를 함께 세어 같은 기록이 두 번 세어진다. 점검은 로그 뷰 `access-log` 로 한다.

## 점검 기준 (이상으로 보는 것)

안내서의 비정상 행위 예시를 이 앱에 맞춘 것. 하나라도 있으면 사후조치.

1. 운영자 IAM 사용자가 아닌 사람 계정의 접속(`postgres` 포함), 모르는 IAM 로그인.
2. 접속 직후 점검 기록이 없는 접속(기억에 없는 접속).
3. Studio 접속(로그인에 `callerIp` 없음)이나 평소와 다른 접속지.
4. 대량 조회·내보내기: 회원 테이블 전체 조회(조건 없는 `SELECT`), `COPY … TO`, Q2 의 내보내기·복제·백업 복원.
5. 사유 없는 수정·삭제(`UPDATE`·`DELETE`·DDL). 데이터 수정은 미리 준비한 SQL 로만 한다(`CLAUDE.md` '프로덕션 접근').
6. Q2 의 IAM 변경·서비스 계정 키·가장(사람이 한 것), Q3 전부.
7. 기록 공백: 접속했는데 Q1 이 0줄, 버킷 잠금·보관 기간·플래그가 위와 다름.
8. 회원 접속기록 버킷(Q4): 운영자가 아닌 계정의 읽기, 제공 대장·열람 요구·운영자 확인 어디에도 맞지 않는 읽기, 허가 범위보다 넓은데 사유가 없는 읽기. `access-log` 뷰를 `protoPayload.serviceName="storage.googleapis.com"` 만으로 조회했을 때(집계 스크립트의 Q4 줄도 같다) 이 버킷 말고 다른 버킷이 보이면 싱크 필터가 넓은 것이다(`infra/README.md` '회원 접속기록 버킷' 5단계).

## 사후조치

- 사유가 있는 것: 점검 기록에 사유(이슈 번호 등)를 적고 끝.
- 사유를 모르는 것: 원인을 확인한다 — 누가(계정), 무엇으로(Cloud Shell·PC·Studio), 무엇을(Q1 문장 종류). 계정이 남의 손에 있을 수 있으면 Google 계정 비밀번호 변경·세션 로그아웃, IAM 역할·Cloud SQL 사용자 회수, 필요하면 `infra/` 로 권한을 다시 적용하고 `docs/access-rights.md` 에 적는다.
- 기록이 빠졌으면: 싱크·플래그를 `infra/` 대로 되돌리는 적용을 하고, 빠진 기간을 점검 기록에 적는다.
- 개인정보 유출이 의심되면 개인정보 보호법 제34조(유출 등의 통지·신고)에 따라 정보주체 통지와 신고를 검토한다.

## 점검 기록

날짜 · 구분(월간 / 접속 직후 / 전환) · 결과(이상 없음 / 이상 N건) · 조치. 내용(문장·IP·회원)은 적지 않는다.

| 날짜 | 구분 | 결과 | 조치 |
|---|---|---|---|
| 2026-12-04 | 전환 | 이상 없음(사람 계정 접속 18회·문장 실행자 모두 사람 계정이고 앱 역할 아님, 연결된 세션 1개. 이때 스크립트는 운영자·다른 계정을 나누지 않았다. 복원·백업은 #146 전환 사유) | 접속지 칸을 `cloudsql.instances.connect` 로 확정, 집계 스크립트 추가(운영자·다른 계정 구분은 Codex 지적으로 같은 PR 에서 더함) |
| 2026-12-07 | 접속 직후 | 이상 없음(로그인 3·connect 1(callerIp 있음)·문장 실행자 5 모두 운영자, Q4 0, Q2·Q3 는 `GenerateAccessToken` 6(앱 서비스 계정, 평소 모습)) | 사유 #104(PR #211 머지 전 집계, 읽기 전용 접속). 전환 런북 4단계 블록을 통째로 붙여 복원 명령이 함께 실행됐으나 `dump.sql` 이 없어 실패하고 되돌려짐(문장 BEGIN·SET·ROLLBACK, 변경 없음). 로그 탐색기 Q1 화면에는 `cloudsqlagent` 줄만 보여 집계 스크립트로 확인 |
| 2026-12-08 | 접속 직후 | 이상 1건(기준 3: Studio 접속, 접속지가 남지 않음). 로그인 9·문장 실행자 2242 모두 운영자, connect 0(Auth Proxy 안 씀), 문장은 SELECT 2002·EXECUTE 240 뿐(쓰기·DDL 없음). 앱 테이블을 읽은 문장은 2건(마이그레이션 전 집계 SQL 을 두 번), 모두 WHERE 있음·LIMIT 없음·회원 계정 테이블 0 — 테이블 미리 보기 없음, 나머지는 Studio 화면이 부른 시스템 조회. Q4 0, Q2·Q3 는 `cloudsql.users.list` 1(운영자, Studio 로그인 화면)·`GenerateAccessToken` 21(앱 서비스 계정, 평소 모습) | 사유 #104(PR #217 머지 전 집계, 읽기 전용). 세션이 '접속 규칙' 을 보지 않고 Studio 를 안내해 생김 → `docs/status.md` 에 운영자에게 접속 방법을 안내하기 전 '접속 규칙' 을 읽으라고 적음(#218) |
