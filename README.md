# Trip Planner

여행 일정, 동선, 공동·개인 예산을 관리하는 Next.js와 PostgreSQL 앱입니다. 개발 현황은 [지금 상태](docs/status.md), 환경 변수는 [.env.example](.env.example)을 참고하세요. IBM Plex Sans KR 글꼴은 설치한 패키지에서 제공합니다.

## Codex 클라우드에서 개발하기

Linux, Node.js 26, 로컬 Docker 소켓과 Compose v2가 필요합니다. 저장소 루트에서 실행하세요.

```bash
npm ci
npm run env:up
npm run env:password
npm run env:test
npm run env:down
```

- 기본 주소는 `http://localhost:3000`입니다. 현재 머신에서만 열립니다. 시험 계정 A 또는 B를 선택하고 개인 터미널에 출력한 비밀번호를 사용하세요. 비밀번호는 공유하지 마세요.
- Node와 PostgreSQL 18은 같은 네트워크 공간을 사용합니다. DB는 그 안의 루프백에서만 연결됩니다. 앱은 소스와 Linux용 의존성을 읽기 전용으로 마운트합니다. 저장소의 환경 파일과 운영 인증 정보는 전달하지 않습니다. 외부 지도·소셜 로그인은 이 구성의 시험 대상에서 제외됩니다.
- 시작할 때 마이그레이션과 시험 계정 준비가 실행됩니다. `env:test`는 DB 격리 설정, 마이그레이션 수, 로그인과 세션을 검사한 뒤 단위 테스트를 실행합니다. 의존성이 바뀌면 종료 후 `npm ci`부터 다시 실행하세요.
- `env:down`은 DB와 암호 볼륨을 유지합니다. `npm run env:reset -- --confirm`은 이 머신의 `trip-codex` 프로젝트 볼륨 두 개를 삭제하고 새 암호로 다시 시작합니다. 같은 머신의 여러 체크아웃에서 동시에 사용하지 마세요.

### 개인 HTTP 미리보기와 세션 재개

Codex 환경 편집에서 HTTP 미리보기에 3000을 추가하고 현재 채팅에 적용하세요. 다른 서버가 3000을 사용하지 않는 상태에서 아래 명령을 실행하세요. `CODEX_PREVIEW_HOST`에는 발급된 URL의 호스트 이름만 입력합니다. 로컬 모드가 실행 중이면 먼저 `npm run env:down`으로 종료하세요.

```bash
read -r -p 'Codex HTTP 미리보기 호스트 이름 입력 ' CODEX_PREVIEW_HOST
CODEX_PREVIEW_HOST="$CODEX_PREVIEW_HOST" /usr/bin/python3 -IS /run/codex/preview.py start 3000 "$(command -v node)" docker/compose.mjs preview
```

미리보기 모드는 모든 인터페이스에서 3000을 수신하므로 격리된 Codex 환경에서만 사용하세요. 실행기는 현재 환경이 깨어날 때 같은 작업 경로와 명령을 다시 사용합니다. 새 환경을 만들면 의존성 설치와 등록이 다시 필요합니다. 자동 실행까지 해제하려면 다음 순서로 종료하세요.

```bash
/usr/bin/python3 -IS /run/codex/preview.py forget 3000
npm run env:down
```

## 로컬 검사

Node.js 26과 npm을 사용합니다. 운영 키와 실제 회원 정보가 없는 깨끗한 작업 디렉터리에서 실행하세요. 아래 빌드 값은 CI 전용 예시입니다.

```bash
npm ci
npm run lint
npm run typecheck
node --test '.github/scripts/*.test.mjs'
npm test
DATABASE_URL=postgresql://ci:ci@ci.invalid/ci BETTER_AUTH_SECRET=ci-build-only-not-a-real-secret-000000 npm run build
bash scripts/check-security.sh
```

마지막 명령은 Linux 일반 사용자 권한, PostgreSQL 서버 도구, OpenSSL, Chrome 또는 Chromium이 필요합니다. 로컬 포트 55439에 임시 DB를 만들고 35431에서 빌드한 앱을 실행합니다. 두 포트가 비어 있어야 합니다. 종료 시 서버와 임시 DB를 정리합니다.

- 동시성 시험은 트랜잭션 순서를 제어해 지출·통화 변경, 일정 참여, 여행 나가기·재참여, 회원 탈퇴의 결과를 검사합니다. [정합성 SQL](scripts/check-trip-integrity.sql)은 의심 행 수만 반환하며 항목별 중복이 가능합니다.
- 같은 여행에 256명이 동시에 저장한 개인 예산을 사용자별로 대조합니다. 예산 저장 SQL은 여행, 권한, 통화, 모임·개인 지출을 요청마다 확인합니다.
- UTC와 Asia/Seoul에서 권한, 세션, 문의 보유 기간을 확인합니다. 브라우저 시험은 두 테스트 계정으로 여행과 일정을 만들고 초대, 나가기, 재참여, 삭제를 확인합니다.
- 지도 호출 지표는 기본적으로 꺼져 있습니다. `MAP_API_METRICS=1`일 때 서버가 시도별로 서비스, 성공 여부와 소요 시간을 기록합니다. 재시도도 한 건으로 셉니다.

개발 서버는 별도의 개발용 DB와 인증 설정을 준비한 뒤 `npm run db:migrate`, `npm run dev` 순서로 시작합니다. [로컬 앱](http://localhost:3000)에서 확인할 수 있습니다.

## 추가 회귀 시험

- `node --conditions=react-server --import tsx scripts/check-db-recovery.cjs`는 DB 환경 변수가 없는 셸에서 임시 PostgreSQL을 중단·재시작해 연결 복구와 트랜잭션 롤백을 확인합니다. PostgreSQL 서버 도구가 PATH에 있어야 하며 포트 55449를 사용합니다.
- `npm test`는 임시 HTTP 서버를 띄워 지도 응답, 형식 오류, 재시도를 검사합니다. 실제 공급자 API는 호출하지 않습니다.
- `bash scripts/check-security.sh`는 시험용 서명 키와 모의 Google 응답으로 실제 인증 핸들러의 로그인 취소, 토큰 교환 실패, 정상 세션 생성, 로그아웃을 확인합니다.
- `TRIP_MOBILE_MATRIX=1 bash scripts/check-security.sh`는 Chromium의 기본 터치 화면 390×844에 320×568, 412×915, 844×390을 더합니다. 각 크기에서 초대 참여와 나가기 버튼을 터치하고 재참여와 화면 가로 넘침을 확인합니다.

## 화면 보안 정책

기본 제한은 모든 응답에 적용합니다. 운영용 빌드에서는 화면마다 nonce를 발급하고 스크립트·이미지·연결 제한을 추가합니다. 기본값은 브라우저 보고 전용이며 위반 내용을 받을 주소를 등록하지 않습니다. 본문을 캐시하던 개인정보 페이지도 HTML은 요청마다 렌더링합니다. 문서 응답에는 `private, no-store`를 적용합니다.

- `bash scripts/check-security.sh`는 추가 제한을 강제합니다. `TRIP_CSP_MODE=report-only bash scripts/check-security.sh`로 기본 모드도 검증합니다.
- 운영에서 `TRIP_CSP_MODE=enforce`로 전환하기 전에 시험 서버에서 Google 로그인과 지도 SDK, 카카오 지도, 핀·타일·검색, 초대, 이전 링크를 열고 브라우저 개발자 도구에서 정책 위반을 확인합니다. 로컬 브라우저 시험은 외부 요청을 차단합니다.

## 동시성 수정 배포 시 주의

구버전(57bc562)은 여행 행 잠금을 사용하지 않습니다. 0026 적용 전에는 구버전의 원화 지출 저장과 수정본의 달러 전환이 동시에 성공해 통화가 어긋날 수 있습니다.

[0026 마이그레이션](drizzle/0026_guard_budget_currencies.sql)은 예산과 지출에 검사 함수와 트리거를 각각 하나씩 추가합니다. 기존 행을 바꾸거나 삭제하지 않습니다. 앱이 사용하는 PostgreSQL READ COMMITTED에서 지출을 먼저 저장하면 기준 통화 변경이 거절됩니다. 통화 변경이 먼저 끝나면 허용되지 않는 통화의 지출 저장이 취소됩니다. 구버전 화면에서는 저장 실패로 표시될 수 있습니다. 통화를 확인한 뒤 다시 입력해야 합니다.

[0027 마이그레이션](drizzle/0027_guard_membership_removal.sql)은 탈퇴·재참여·소유권 승계와 여행·일정 삭제가 겹칠 때 뒤늦게 커밋한 데이터를 연쇄 삭제하지 않도록 충돌한 작업을 취소합니다. 기존 데이터를 수정하지 않습니다. 수정본은 탈퇴와 재참여의 DB 작업에서 직렬화 충돌 또는 교착이 발생하면 한 번만 재시도합니다. 구버전은 최초 요청에서 실패할 수 있습니다.

[0028 마이그레이션](drizzle/0028_guard_schedule_trip_links.sql)은 여행을 나가거나 재참여하면서 개인 일정을 옮길 때 지출이 다른 여행의 일정에 연결되지 않도록 검사합니다. 예산 쓰기도 충돌 시 DB 트랜잭션을 한 번 재시도합니다. 기존의 잘못된 연결은 자동 복구하지 않습니다. 정합성 집계에서 `expense_other_trip`이 0보다 크면 연결을 확인할 때까지 해당 기록 삭제와 전환을 보류합니다.

첫 정리 작업은 답변 후 한국 달력 기준 1년이 지난 기존 문의도 삭제합니다. 배포 전 [읽기 전용 만료 건수](scripts/check-inquiry-expiry.sql)와 백업 상태를 확인합니다. 집계 시각과 실행 시각 사이에 추가로 만료될 수 있습니다.

1. 전환 전에 구버전으로 새 쓰기가 들어오지 않게 하고 진행 중인 요청을 비웁니다. 두 버전이 겹칠 때 구버전이 멤버 행과 여행 행을 다른 순서로 잠그면 교착으로 한 작업이 취소될 수 있습니다.
2. 적용 전후 [정합성 집계](scripts/check-trip-integrity.sql)를 비교합니다. 기존 오류는 자동으로 복구되지 않습니다. 통화가 맞지 않거나 예산 설정이 없는 지출은 기록 이동·복사도 실패할 수 있으므로 먼저 원인을 확인합니다. 운영 DB 검사는 저장소의 권한 절차를 따릅니다.
3. 0026·0027·0028 적용 완료 확인 후 앱을 전환합니다. 트리거 설치 중 관련 테이블의 쓰기가 잠시 대기할 수 있습니다. 앱만 롤백할 때도 DB의 세 마이그레이션은 유지하고 구버전의 충돌 요청은 최신 상태를 확인한 뒤 다시 시도합니다.
