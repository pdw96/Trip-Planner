# 독립 스테이징 DB 전환

이 디렉터리는 기존 공유 인스턴스와 다른 GCP 프로젝트 및 상태 버킷을 사용한다. 앱과 마이그레이션은 동일한 스테이징 전용 IAM 신원을 쓴다. 운영 DB를 복사하지 않고 기존 마이그레이션과 시험 계정 A·B로 시작한다. 기존 시험 데이터와 배포는 자동으로 이전·삭제되지 않는다.

## 생성 전

1. 월 예산과 실제 서울 리전 가격을 확인한다. 상시 Enterprise 공유 코어 db-f1-micro, SSD 10 GiB, 서울 자동 백업 2개, 네트워크·로그·상태 저장 비용을 포함한다. 디스크 자동 증설은 꺼져 있으므로 용량을 감시한다. 예산 알림은 결제 상한을 강제하지 않는다.
2. 운영·지도와 다른 빈 개발 프로젝트에 결제, Cloud SQL Admin, IAM, IAM Credentials, STS, Cloud Resource Manager API와 할당량을 확인한다. 개발 프로젝트에만 권한이 있는 단기 실행 신원을 사용한다. 운영 Terraform 상태와 별도로 접근 제한 및 버전 관리를 설정한 전용 GCS 버킷을 준비한다.
3. 이 폴더의 무시되는 backend.hcl에는 bucket만, terraform.tfvars에는 project_id, project_number(문자열), production_project_id, maps_project_id를 적는다. 실제 프로젝트 번호와 Vercel 팀·프로젝트 이름을 대조한다. ID와 계획 파일은 커밋하지 않는다.

## 준비와 검토

저장소 루트에서 실행한다. 기존 staging용 Actions는 이 루트를 적용하지 않는다. CI는 자격증명 없이 모의 공급자만 사용한다.

```sh
terraform -chdir=infra/staging-db init -backend-config=backend.hcl -lockfile=readonly
terraform -chdir=infra/staging-db validate
terraform -chdir=infra/staging-db test
terraform -chdir=infra/staging-db plan -out=plan.out
terraform -chdir=infra/staging-db show plan.out
```

최초 계획의 관리 대상은 신규 개발 프로젝트의 인스턴스·DB·SQL 사용자·서비스 계정·IAM 역할 2개·WIF 풀·공급자·신원 연결 총 9개 생성뿐이다. 대상 미확정, 기존 자원 갱신·교체·삭제, 운영 권한 변경이 있으면 중단한다. 비용과 계획 승인 후에만 저장한 계획을 적용한다.

```sh
terraform -chdir=infra/staging-db apply plan.out
terraform -chdir=infra/staging-db output -json isolated_staging
```

## 권한 설정과 전환

1. Cloud SQL Auth Proxy로 새 프로젝트의 asia-northeast3:trip-planner-staging에만 연결한다. postgres 초기 관리 인증은 보안 채널에서 준비한다. 새 DB의 소유자·공개 연결 회수·동시 연결 5개·명령당 15초 제한을 설정한다. bootstrap.sql은 빈 DB에서만 실행한다.

```sh
psql -X -h 127.0.0.1 -p "$PROXY_PORT" -U postgres -d trip_planner_staging -v ON_ERROR_STOP=1 -v project_id="$STAGING_PROJECT_ID" -f infra/staging-db/bootstrap.sql
```

2. 기존 설정으로도 동작하는 연결 검사 코드를 먼저 배포한다. 시험 배포와 쓰기를 일시 중지한다. Terraform 출력의 두 필드를 기존 staging 전용 변수 파일에 isolated_staging 객체로 추가한다. 생략하면 기존 연결을 유지한다. 전환 후에는 해당 값을 지우지 않는다.
3. 기존 dev 전용 Terraform 승인 절차로 계획을 검토한다. Vercel staging에 한정해 STAGING_DB_TARGET 생성과 CLOUD_SQL_INSTANCE, CLOUD_SQL_IAM_USER, GCP_SERVICE_ACCOUNT_EMAIL, GCP_WIF_AUDIENCE 값 갱신만 허용한다. DB 이름은 trip_planner_staging 그대로다. Google 자원 변경, 다른 환경, 대상 미확정, 삭제·교체가 있다면 중단한다.
4. 적용 후 합의된 dev 커밋을 staging으로 새로 빌드한다. 환경 변수 변경만으로 기존 배포는 바뀌지 않는다. 빌드 시 인스턴스·계정·대상을 검사하고 실제 DB와 소유자, PostgreSQL 18, 운영 DB 부재를 확인한 후 스키마를 처리한다. 시험 계정 로그인과 초대, 저장 후 조회, 개인 지출 격리, 탈퇴·재참여 및 배포 로그를 확인한다.
5. 새 배포가 정상일 때만 시험 트래픽을 재개한다. 이전 배포 접근을 차단한다. 기존 시험 신원의 운영 프로젝트 WIF·SQL 권한과 공유 인스턴스의 옛 시험 DB는 별도 승인과 의존성 검토 후 정리한다. 그 전까지 기존 신원의 권한은 남는다. 다른 인프라의 자원 주소를 새 상태로 옮기지 않는다.

실패 시 시험 도메인을 닫고 독립 DB에서 검증한 앱을 다시 빌드한다. 이전 공유 DB 배포로 자동 롤백하지 않는다. 운영 배포와 성능 시험 인스턴스 생성은 이 절차에 포함되지 않는다.
