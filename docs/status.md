# 지금 상태

2026-12-27 기준. 새 세션은 이 파일부터 읽는다. 여기에는 지금 할 일과, 어느 파일을 고치든 필요한 함정만 둔다. 특정 파일에만 필요한 팁은 `.claude/rules/`(그 파일을 열면 Claude Code 가 불러온다), 여러 단계 절차는 `.claude/skills/`, 끝난 일의 기록은 PR·git 이 맡는다(#108, 공식 권고 https://code.claude.com/docs/en/memory).

## 다음 할 일

사용자가 열린 이슈에서 고른다.

- **시작할 때 먼저**: 열린 출시 PR(`dev`→`main`)과 배포 확인 댓글이 빠진 출시(머지된 출시 PR)를 본다. 빠진 확인이 있으면 그것부터 한다(CLAUDE.md '브랜치와 출시').
- **부산 여행(2026-12-31 ~ 2027-01-02) 전에 최대한 끝낸다(2026-12-10 사용자 목표)**. 사용자가 앱에서 세션을 둘까지 열어 줄을 나란히 진행한다. 줄 나누기(제안):
  - A 여행에 쓸 것: 네이버 길찾기(#109)·넣을 때 지역 확인(#247)은 12/12(한국 시간)부터 켜진다 — 사용자가 안드로이드에서 눌러 보는 확인은 #117. 출발지는 앞 장소(시트에서 출발지 → 도착지 차례로 고름, #260). 좌표가 엉뚱하다는 말이 오면 `src/lib/naver-directions.ts` 의 `mapx`/`mapy` 단위 가정(10^7 배)부터 본다. 다음 A 줄은 사용자가 고른다.
  - 2026-12-27 로컬에서 부산 2박 3일을 두 계정·휴대폰 크기로 처음부터 끝까지 해 봤다(지도 그림만 가짜). 나온 버그는 #347 하나다. 결과와 진짜 휴대폰에서만 볼 수 있는 것은 #117.
  - B 처리방침: 2026-12-23 판(회원 접속기록 #164)이 시행 중이다(2026-12-24 프로덕션 `/privacy` 에서 확인). 이 판에는 시행 전에 카카오(#287, 표지 `kakaoMaps`)와 서문의 운영자 이름 빼기를 함께 실었다 — 새 판을 따로 내지 않고 얹기로 사용자가 정했고, 카카오 내용의 공지는 7일에 못 미친다(사용자가 받아들인 예외). 1인 운영에 맞춰 줄이는 일은 12/13 판에서 했다. 개정할 것은 모음 이슈 #284 에 모았다가 한 판으로 낸다(#276) — 처리방침이 필요한 새 기능은 꺼 둔 채 머지한다. 첫 항목은 서비스 이름(#258)·자기 도메인(#274)이고, 둘은 끌 수 없어 그 PR 이 새 판을 낸다. 언제 낼지는 사용자가 고른다. 마이그레이션 PR 은 다른 것과 동시에 두지 않는다.
  - 앱 안 문의 1년 보관: 첫 답이 1년이 되는 2027-12 전에 만료 세션 정리(`/api/internal/purge`)에 '답한 지 1년 지난 문의 지우기'를 더한다(처리방침 2번 보유 기간).
  - C 화면: 다음 화면 일은 사용자가 고른다(#117 '정해야 할 것' 6·7 은 #281 에서 고침). 화면에만 쓰는 기억(지역 확인 줄 닫기, #277)은 브라우저 localStorage 에 둔다 — 서버로 보내지 않고 쿠키가 아니라 처리방침 7번(쿠키)을 고치지 않았다(Claude 해석). 서버로 보내거나 회원을 알아볼 값을 넣게 되면 처리방침을 다시 본다.
  - 동시에 돌릴 때 부딪히는 곳: 마이그레이션(`src/db/schema.ts`·`drizzle/`)과 처리방침 판(`src/app/privacy/**`)을 내는 세션은 동시에 하나씩(번호·판이 엇갈린다). 꺼 둔 채 머지하는 기능(#284)은 판을 내지 않으니 여기에 들지 않는다. '다음 할 일' 은 둘 다 고치니 나중에 머지하는 쪽이 `dev` 를 받아 맞춘다.
  - #299 는 끝났다(2026-12-22). 사용자가 할 일 하나: 며칠 써 보고 이상이 없으면 앱 로그인용 Google 클라이언트의 옛 비밀(사용 중지해 둔 것)을 삭제한다. 비밀을 바꿀 때는 `infra/README.md` '비밀 바꾸기'.
  - 여행 뒤(2027-01-03~): #274 자기 도메인·#258 서비스 이름(처리방침 새 판, 12/23 판 시행 뒤), #165 앱 GCP 이전(보류), #127 추억의 내가 쓴 돈, #137 방문 통계.
  - 사용자가 12월에 할 수 있는 것: #186 보안 점검자 견적.
- **국내 여행은 카카오(#287)**: 설계 `docs/superpowers/specs/2026-12-17-domestic-kakao-trips-design.md`. PR 셋으로 나눠 모두 꺼 둔 채(처리방침 표지 `kakaoMaps` 없이) 머지한다.
  - ① 여행 종류·검색·넣기·링크(PR #288, 마이그레이션 0024), ② 카카오 지도(PR #289), ③ 대중교통·시군구·좌표 새로 받기(PR #290, 마이그레이션 0025)가 머지됐다. 동작 요약은 `.claude/rules/maps.md` '카카오'.
  - 2026-12-23(한국 0시) 표지 `kakaoMaps` 를 단 12/23 판이 시행되며 켜졌다. 사용자 확인은 #117. 롤백 금지선은 아래 '알아 둘 것'.
  - 사람이 할 일(2026-12-18 Vercel 환경 변수 이름으로 확인): `KAKAO_REST_API_KEY`(Production, Sensitive)는 있다. `NEXT_PUBLIC_KAKAO_MAP_JS_KEY` 도 있다(2026-12-18 확인, #117: 로컬에서 쓴 키와 같은 값, #291 머지 배포 `dpl_4PSips…` 가 시작되기 약 45초 전에 들어감 — 빌드 때 코드에 박히는 값이라 넣은 뒤의 배포부터 쓰인다). 카카오가 프로덕션 도메인을 JavaScript SDK 도메인으로 허용하는 것도 같은 날 확인했다. 세션의 허용 호스트 `dapi.kakao.com` 과 시험용 키 네트워크 시크릿은 2026-12-18 넣었다.
  - 세션에서 실제 응답으로 확인한 것(2026-12-18, 시험용 REST 키): 키워드 검색(반경 검색은 정확도순이 맞다 — `.claude/rules/maps.md`), 대중교통 시간·노선·환승과 직선으로 떨어지는 경우(짧은 거리·같은 점·도시 사이·바다), 시군구 코드가 표와 같은 체계인지(개편 지역 포함 18곳), 좌표 새로 받기·지역 채우기·하루 동선·여행 한 줄을 앱 코드로 한 번에. 2026-12-18 로컬(`localhost:3000`, 폭 390px)에서 진짜 JS 키·진짜 SDK 로도 확인함(방법은 `.claude/rules/maps.md`): 카카오 지도가 뜨고 핀 세 곳이 제자리, 1일차 번호 핀과 대중교통 실선, 이동 줄 시간·노선, '가 볼 곳'과 일정 칸 모두 카카오 검색 → 넣기, 시군구 채움, 목록 한 줄, Google·네이버 요청 0건(기록: #117). 휴대폰 카카오맵 앱 열기는 안드로이드에서 일부만 확인했다(`.claude/rules/maps.md` '링크', 남은 것은 #117). 표에 없는 시군구 코드는 Vercel 로그 `[regions] 표에 없는 시군구 코드:` 로 보인다 — 나오면 `scripts/region-table/sgg.mjs` 로 표를 다시 만든다.
  - 켠 뒤 볼 것: 대중교통 무료량(하루 1,000건). 한 날을 열면 구간 수만큼 부른다. 넘으면 그날 남은 이동 줄이 "불러오지 못했어요" 다(`[kakao] 대중교통 실패 400 -10`, 오류 알림이 운다). 자주 넘으면 짧은 서버 캐시를 정한다(설계 '하루 동선').
- **Google 하루 상한(#332)**: 여행 뒤(2027-01-03 부터) 3,000 을 더 낮출지 본다. 지도 그림(Maps JavaScript API)의 하루 상한은 아직 보지 않았다. 방법은 `infra/README.md` '외부 호출 횟수 제한'.
- **공개 일정(#186)**: 2027년 상반기 외부 공개가 목표다. 순서(제안, 사용자가 정한다): 보안 점검자 견적(12월부터) → 02 점검 준비(전체 `/security-review`) → 03 사람 보안 점검(그동안 위험 경로·인가 코드를 크게 바꾸지 않는다) → 04 지적 고치고 재점검 → 05~06 공개. 공개 때 넣을 인가 기능(#144·#121)과 자기 도메인(#165)은 점검 **전에** 머지해야 점검 범위에 든다 — 무엇을 넣을지 사용자가 3월 전에 정한다. 점검 범위는 #186. 변호사 질문은 하지 않는다(사용자 방침 2026-12-11, 아래 '알아 둘 것').
- **처리방침**: 12/23 판(접속기록·카카오)이 시행 중이다. 처리방침이 필요한 새 기능(새 칸·외부 서비스·쿠키·로그 보관·수탁자·국외 이전)은 판 표지 없이 꺼 둔 채 머지하고 #284 에 적는다(#276). 판 내는 법은 `.claude/rules/privacy-policy.md`(처리방침·스키마 등 그 파일의 경로를 열 때만 불러와지니 새 파일만 고치는 기능도 여기를 따른다).
- **#164 회원 접속기록**: 버킷 적용·`MEMBER_ACCESS_BUCKET` 은 2026-12-14 끝났고, 처리방침 2026-12-23 판의 `memberAccessLog` 표지가 그날 0시(한국)부터 접속·탈퇴 기록을 켠다. 시행 뒤 운영자 확인(파일이 쌓이는지 — 2026-12-22 #299 적용으로 `MEMBER_ACCESS_BUCKET`·`GCP_*` 를 다시 보냈으므로 그 값의 첫 확인이기도 하다, 운영자 읽기가 접속기록 버킷에 남는지, 약 94일 뒤 첫 파일이 지워졌는지)은 #117. 시행 중 프로덕션에서 버킷 설정이 빠지면 탈퇴가 멈춘다(`withdrawalRecordPlan`, 오류 알림으로 보임). 열람·수사 요청 대응은 `docs/runbooks/member-access-requests.md`. 뒤 판이 표지를 빼면 기록이 멈춘다(`.claude/rules/privacy-policy.md`).
- **Terraform**: `infra/vercel/`·`infra/staging/` 은 Actions 가 적용한다(#300). 남은 것은 #204(`infra/` 는 plan 만 자동, 적용은 운영자 — 급하지 않다)이고, #205(`infra/`·`infra/github/` 적용까지 자동)는 보안 점검(#186) 뒤. 옛 `human-approved` 라벨의 설명을 바꾸는 한 칸(`update github_issue_label.human_approved description`)은 다음에 `infra/github/` 를 적용할 때 함께 나간다 — 그것만을 위해 적용하지 않아도 된다.
- Projects(#230): 쓰지 않는다. 공식 출시(공개 베타 끝) 뒤 다시 본다(사용자 결정 2026-12-11). 그때 스레드가 `.claude/settings.json` deny 를 읽는지부터 보고, 읽지 않으면 스레드를 막을 장치(claude.ai 커넥터에서 Vercel 런타임 로그·관측 도구 끄기 등)를 먼저 정한다.
- 운영자: 접속기록 월간 점검은 `docs/access-log-review.md`(매월 첫 평일). Vercel 의 Neon 통합은 다른 프로젝트 DB 2개가 쓰므로 Uninstall 하지 않는다.
- 개선: #120 남은 지적 모음
- 사용자 결정 대기: 통계가 배포마다 다시 계산되는 것(#120)
- 사용자 확인: #117 실제로 써 볼 것
- Dependabot PR 이 오면 `dependabot-pr` 스킬대로 처리한다(세션이 확인할 PR 은 사용자가 새 세션에 맡긴다).

## 찾는 곳

- 끝난 이슈의 내용·이유: 그 이슈를 닫은 PR 본문(`git log` 의 `(#PR)`). 고치지 않은 지적은 PR 본문 "남은 지적"과 #120.
- 설계: `docs/superpowers/specs/`, 구현 계획: `docs/superpowers/plans/`, 운영 절차: `docs/runbooks/`, 프로덕션 접근과 막는 장치: `docs/production-access.md`.
- 시험 서버·출시 흐름(#292): 설계 `docs/superpowers/specs/2026-12-18-staging-server-design.md`, 자원 `infra/staging/`·`infra/github/`, 적용·확인·비상 절차 `infra/README.md` '시험 서버·GitHub 흐름'.
- 프로덕션 DB(서울 Cloud SQL, #146): 자원 `infra/`(Terraform, 운영자가 Cloud Shell 에서 적용), 운영 절차 `infra/README.md`, 전환 기록 `docs/runbooks/2026-12-db-seoul-cutover.md`, 운영자 접속기록 점검 `docs/access-log-review.md`, 권한 기록 `docs/access-rights.md`.
- 경로 규칙(`.claude/rules/`): `migrations`(스키마·마이그레이션), `logging`(로그 거르개), `queries`(쿼리·Server Action 권한 조건), `budget`(돈·환율), `ui`(화면 코드), `maps`(지도·장소·동선·외부 API), `github-and-deps`(워크플로·의존성·tsconfig·Biome). 스킬: `browser-check`(로그인한 화면 확인), `dependabot-pr`.

## 알아 둘 것

- **처리방침·동의·법 대응은 법이 요구하는 최소로 시작한다(사용자 방침 2026-12-11).** 법정 항목(개인정보 보호법 제30조①·시행령 제31조①)만 갖추고, 작성지침 '권장'이나 대기업 수준의 장치(별도 동의·조회 기록 등)는 미리 넣지 않는다. 법 개정이나 실제 권고·시정 조치가 나오면 그때 더한다. 변호사 질문도 미리 하지 않는다. 1인 운영이라는 점을 설계의 기준으로 삼는다.

- **롤백 금지선**(`.claude/rules/migrations.md`): 아래 배포보다 이전 배포로 Instant Rollback 하지 않고, 고친 코드를 새로 배포한다. #292 부터 새 줄의 기준은 그 마이그레이션을 담은 출시 PR 의 머지 커밋·프로덕션 배포다.
  - 마이그레이션 0008(#89, 머지 커밋 `7ff21c0`): 옛 코드가 `budget_items.owner_user_id` 를 몰라 남의 내 돈 지출이 모두에게 보인다.
  - DB 전환(#146): 2026-12-04 의 전환 배포(`dpl_DEMrtYB…`)보다 이전 배포는 Neon 을 가리키도록 빌드돼 있다. 그 배포로 되돌리지 않는다 — Neon 은 같은 날 통합 해제·삭제해 그 배포는 DB 에 붙지 못한다.
  - 척추·잔뼈(#211, 머지 커밋 `9a91b04`, 배포 `dpl_38rvxayHb7hwcUDTeuHqdgYyLeze`, 마이그레이션 0014·0015): 옛 코드가 `schedule_item_people`·잔뼈 규칙을 몰라 개인 일정이 여행 사람 모두에게 보이고 누구나 고치거나 지울 수 있다.
  - 권한 나누기(#104 PR 1 #217, 머지 커밋 `6e52e6a`, 배포 `dpl_CPjPWNnyThk4rPXp8s6LjAasrH3e`, 마이그레이션 0016~0019): 옛 코드가 `trip_members.role` 을 몰라 보기만 함께하는 사람도 모두의 일정·장소·숙소·예산을 고치고 지울 수 있다.
  - 만료 세션 정리(#196, 머지 커밋 `aa59ea2`, 배포 `dpl_5Q74BC2P9yjfDLFdfAtDvcLKmYQ4`): 처리방침(12/12 판)이 로그인 기록에 IP·브라우저 정보를 저장하지 않고 만료 기록을 매시간 지운다고 적는다. 이전 배포는 둘 다 하지 않아 처리방침과 어긋난다.
  - 회원 접속기록(#164, PR #272): 2026-12-23 판 시행 뒤에는 #272 의 배포보다 이전 배포로 되돌리지 않는다. 옛 코드의 판 목록에는 `memberAccessLog` 표지가 없어 접속·탈퇴 기록이 멈추고, 처리방침(3개월 보관)과 어긋난다. 시행 전(12/22 까지)에는 되돌려도 된다. 머지 커밋·배포 id 는 배포 확인 뒤 채운다.
  - 비밀 교체(#299): 2026-12-22 Redeploy(`dpl_2zqNUFf1nG7N7e2DVNfh4xYiNGZx`)보다 이전 배포는 사용 중지한 옛 Google 로그인 비밀을 품고 있어 로그인이 되지 않는다. 꼭 되돌려야 하면 옛 비밀을 먼저 다시 켠다(삭제한 뒤에는 되돌릴 수 없다).
  - 국내 여행 카카오(#287): 2026-12-23 시행 뒤에는 ① 배포(#288, 머지 커밋 `c48656d`)보다 이전 배포로 되돌리지 않는다. 옛 코드는 `google_place_id` 가 빈 카카오 장소를 몰라 하루 동선 등이 깨진다. 시행 전에는 되돌려도 된다.
  - 여행지·나라 칸 삭제(#134 PR 2, 마이그레이션 0021): #134 PR 1 배포(#222, 머지 커밋 `a282196`, 배포 `dpl_FiwdkgR5cP5JMvfAT2Zji4kwuhJU`)보다 이전 배포는 지운 두 칸을 읽어 목록·여행 화면이 오류로 열리지 않는다. 그 배포까지는 되돌려도 된다.
- **만료 세션 정리 감시(#194)**: Claude 예약 작업 "만료 세션 정리 확인 (#194)"(`trig_01TVR6eHpR89vmQNCFWprH8u`)이 매일 14:23(KST) 통계 주소의 `purge.lastRunAt` 을 보고, 3시간보다 오래됐거나 비었으면 `만료 세션 정리가 멈춤`(bug) 이슈를 연다. 처리방침이 "매시간 정리"를 약속하므로 그 이슈는 바로 고친다.
- **네이버 지역 검색(#109)**: 키 `NAVER_SEARCH_CLIENT_ID`·`SECRET`(NAVER API HUB, Vercel Production Sensitive). 세션 네트워크는 `naverapihub.apigw.ntruss.com` 을 막고 세션에 키도 없어 실제 응답은 프로덕션에서만 확인된다. 기능은 처리방침 판의 `naverLocalSearch` 표지가 켠다 — 새 처리방침 판을 만들 때 이 표지와 11조 네이버 문단을 옮기지 않으면 기능이 꺼진다. 공식 문서 `api.ncloud-docs.com` 은 허용 호스트에 더했다(2026-12-10). 지역 출처: 사람이 고른 지역(`region_source='user'`)만 네이버 검색어에 붙는다. 새 국내 장소는 넣기 전에 지역 칸을 보여 `user` 로 넣고(#247, `previewPlaceRegionAction`), 그 전에 넣은 자동 지역은 여행 화면 확인 줄(#246)이 맡는다. 국내 장소를 어디 자료로 둘지는 #287 에서 정했다: 새 국내 여행은 카카오(위 '다음 할 일'), 기존 여행은 그대로 Google + 네이버 링크, 해외 여행은 네이버 링크 없음.
- **카카오 무료량(#287)**: 카카오맵 API 무료 쿼터는 개발자 계정에서 **첫 번째로 활성화한 앱**에만 있다(키워드 검색 하루 100,000, 대중교통 1,000, 지도 JS SDK 300,000). 카카오 앱을 새로 만들거나 키를 바꿀 때 그 계정에 이미 다른 앱이 있는지 먼저 본다. 비즈월렛을 연결하지 않으면 넘어도 요금 없이 실패(`-10`)만 한다. 키·검색·저장 규칙은 `.claude/rules/maps.md` '카카오'.
- **DB 연결 재시도(#214·#215)**: Cloud SQL 커넥터가 낡은 인증서로 실패하면 새로 만들어 한 번 다시 붙는다. Vercel Logs 의 `[db] 연결 실패 — 커넥터를 새로 만들어 다시 붙는다` 경고(매시 17분 근처)는 정상이다. 그 뒤에도 `28000`·연결 실패 오류가 나면 #214 를 다시 연다.
- **고치기 양식(#347)**: 저장된 값을 채워 여는 양식은 `src/app/trips/form-base-fields.tsx` 로 열 때의 값도 함께 보내고, Server Action 은 손대지 않은 칸을 쓰지 않는다(`src/lib/form-base.ts`). 새 고치기 양식이나 칸을 더할 때 빠뜨리면, 켜 둔 화면에서 저장할 때 다른 사람이 그 사이 고친 값이 알림 없이 지워진다.
- **Server Action 의 `notFound()`**: Next 는 액션 결과를 거부(404)로 돌려주며 다시 그린 페이지를 함께 보낸다. 권한이 바뀌어 막힌 저장이면 다시 그린 화면에서 양식이 사라져 오류를 보일 곳이 없다. 여행 화면은 권한이 고치기 → 보기만으로 바뀐 것을 `RoleChangeNotice`(#279)가 알린다. 새 권한 갈래를 더하면 이 알림이 맞는지 본다.
- **Dependabot ignore**: 없음(`@dependabot ignore …` 를 쓰면 여기 적는다. 확인은 `@dependabot show <패키지> ignore conditions`).
- **브랜치(#292)**: 기본 브랜치는 `dev` 다(`infra/github/` 적용 뒤). 클라우드 세션은 기본 브랜치를 받고, PR 의 기본 대상도 `dev` 다. 기능 PR → `dev` 는 squash, 출시 PR(`dev`→`main`)과 되합치기(`main`→`dev`)는 **일반 merge** 다 — squash 하면 `dev` 와 `main` 의 역사가 갈라져 다음 출시 PR 이 충돌한다(`main` 규칙은 merge 만 허용). `main` 에는 출시 머지 커밋이 쌓여 `dev` 보다 앞선 것처럼 보이지만 내용 차이는 없다. `dev` 에 새 머지가 들어오면 출시 PR 의 머리 커밋이 바뀌어 승인을 다시 묻는다.
- **로그(#149)**: 서버 `console.*` 출력은 `src/lib/log-scrub.ts` 를 지나 오류 메시지가 지워지지만, 평범한 글자는 그대로 지나간다 — 회원 데이터를 로그 글자에 끼우지 않는다. 로그에 남길 고정 문구는 `LoggableError` 로 던진다. 빌드 로그는 거르지 않는다(prerender 중 오류는 메시지·props 가 빌드 로그에 그대로). 비밀값은 URL 경로·쿼리에 두지 않는다(Vercel 요청 로그가 경로를 모두 적는다). 초대 비밀값이 잠깐 남는 곳(요청 로그, 로그인 중 Better Auth `verification` 행 — 10분 뒤 쓸 수 없고 매시간 정리(#194)가 지움, 옛 `/invite/<토큰>` 링크의 경로)은 공유 설계 §5.3 의 6 과 `/invite#<토큰>` 변경(#149) — #142 에 적을 때 지금 코드로 다시 본다.
- **배포**:
  - Vercel 은 Pro 요금제다(하루 배포 6000회, `docs/limits`). Hobby 때 하루 100회 한도 때문에 만든 설정이 남아 있고, 빌드 시간·비용을 아끼려고 그대로 둔다: `vercel.json` 이 작업 브랜치(`claude/*`, `ccr-*`) 미리보기를 끄고, 문서·`.claude`·`.github`·`infra`·`*.test.mjs` 만 바뀐 커밋은 빌드를 건너뛴다. 그래서 PR 에는 미리보기가 없고 `next build` 는 CI `check` 가 확인한다.
  - 프리뷰는 DB 접속 정보를 받지 않는다. 모듈 최상위에서 환경 변수를 요구하면 프리뷰 빌드가 멈추니, `src/db/index.ts` 처럼 첫 사용 때 확인한다(`src/lib/lazy-proxy.ts`). 로컬 재현: `env -u DATABASE_URL VERCEL_ENV=preview npx next build`. Vercel 의 `ignoreCommand` 환경에는 `origin` 리모트가 없다(#153).
  - 시험 서버(#292): `dev` 를 따라가는 Vercel 사용자 지정 환경 `staging`. 주소: `https://trip-planner-staging-pdw96.vercel.app`(2026-12-21 적용). 시험 DB 는 같은 Cloud SQL 의 `trip_planner_staging`, 로그인은 시험 계정 A·B 뿐이다. Vercel 보호가 `*.vercel.app` 을 막아 사용자는 휴대폰에서 Vercel 로그인 한 번으로 쓰고, 세션은 화면을 열지 않고 Vercel MCP 로 READY·빌드 로그만 본다(사용자 결정 2026-12-21). 대시보드에서 환경 변수를 고칠 때는 `infra/README.md` '대시보드에서 환경 변수를 고칠 때'(같은 이름의 줄이 환경마다 있다 — 2026-12-21 프로덕션 지도 키 사고).
  - 세션에서 프로덕션 주소를 부르면 가끔 403 과 "Vercel Security Checkpoint" 화면(머리글 `X-Vercel-Mitigated: challenge`)이 온다. 앱 고장이 아니다. 2026-12-27 에는 20초쯤 뒤 다시 부르니 200 이었다. `Retry-After` 만큼 기다려 다시 부르고 판정한다(#194 예약 작업이 연 이슈도 이 경우인지 먼저 본다).
  - 세션 네트워크는 `*.vercel.app` 을 막고 프로덕션 도메인 `trip-planner-beta-pink.vercel.app` 만 열려 있다. 배포 확인은 Vercel MCP 의 READY, 마이그레이션 적용은 빌드 로그(`list_deployment_events`)의 `migrate:` 줄. 런타임 로그·오류 도구는 deny(#142). 오류는 Vercel 오류 알림(#263)으로 안다: 처리되지 않은 요청 오류(`onRequestError`)와 서버 코드가 `logServerError` 로 남긴 오류마다 사용자 지정 지표 `app.server_error` 에 1이 남고(`src/lib/server-error.ts`, 속성 없음), 운영자가 건 모니터 '서버 오류(5xx)'·'앱 오류'(5분 창, 0 초과, Vercel → Observability → Alerts)가 운영자 Gmail 로 알린다(개인 Gmail 에서 `from:notifications@vercel.com subject:"Alert on trip-planner"` 전달 필터). 한 번 울린 알림은 끝날 때까지 다시 보내지 않는다(2026-12-12 시험). 두 모니터는 2026-12-12 걸었고 운영자 Gmail 까지 오는 것을 확인했다. 알림 화면의 'Recommended Alert Tuning'(기준을 올리자는 Vercel AI 제안)은 적용하지 않는다 — 기준을 올리면 '알림 없음 = 0건'이 성립하지 않는다. console 을 가로채 세면 Vercel 런타임 안에서 라이브러리 경고까지 오류로 세진다(#265·#266 배포에서 확인) — 서버 코드의 오류 로그는 `console.error` 대신 `logServerError` 로 남긴다. 배포 뒤 1시간 안에 알림이 없으면 0건, 오면 운영자가 Logs(Pro + Observability Plus 라 30일 보관, 한 번에 연속 14일까지 봄)에서 건수·종류만 알려 준다. 경고(`console.warn`)는 세지 않는다. Observability Plus 를 끄거나 모니터를 지우면 '알림 없음 = 0건'이 성립하지 않으니 이 기준을 다시 본다.
- **커넥터**: 막힌 것(Neon, Vercel 쓰기, `GCP SQL` 쓰기)과 이유는 `docs/production-access.md`. `GCP SQL`·`GCP Logging` 은 읽기 전용이고 도구 인자에 DB 프로젝트 ID 가 필요하다(저장소에 적지 않음 — 운영자에게 묻는다). 로그는 `_Required` 만 읽힌다. OAuth 앱이 테스트 상태라 7일마다 다시 연결해야 한다(끊기면 사용자에게 알린다).
- **도구**:
  - 법령은 법제처 MCP(`klaw_mcp`)의 `get_article` 로 받아 그 본문만 인용한다. 고시(행정규칙)는 조회되지 않으니 공식 안내서·law.go.kr 링크로 적고 사람 확인으로 넘긴다.
  - 라이브러리 문서는 Context7 계정 커넥터(`version` 에 package.json 버전). Next 는 `node_modules/next/dist/docs` 가 먼저. npm 최신은 `npm view <패키지> dist-tags` 로 `rc` 같은 태그도 본다.
  - Google Cloud 문서(`cloud.google.com` → `docs.cloud.google.com`)는 세션 네트워크가 막는다. Context7 의 `/websites/cloud_google_logging` 처럼 받는다. Terraform provider 동작은 문서보다 소스(`raw.githubusercontent.com/hashicorp/terraform-provider-google/…`)가 정확하다 — `_Default` 싱크·버킷 넘겨받기를 거기서 확인했다(#197).
  - 모든 검사가 이미 통과한 PR 은 GitHub 가 자동 머지 켜기를 거절한다("clean status"). 리뷰 종료 기준을 채웠으면 바로 squash 머지한다(#42. 출시 PR 은 일반 merge).
  - 머지된 작업 브랜치를 다시 쓸 때 auto 모드에서 `--force-with-lease` 가 막힐 수 있다. 새 `dev` 위 커밋에 옛 원격 브랜치를 merge 해 일반 push 한다(#97).
  - 검사를 `| tail` 로 보면 종료 코드가 가려진다. 커밋 전 `npm run lint` 는 출력을 파일로 보내고 종료 코드를 따로 본다(#15).
  - 컨테이너의 `node_modules` 가 lock 보다 낡을 수 있다. lint 가 `biome.json` 을 못 읽는 등 설정 오류가 나면 `npm ci`(#91).
  - 운영자에게 프로덕션 DB 의 SQL 을 부탁할 때는 런북 블록을 가리키지 말고 접속 명령과 SQL 을 그대로 준다. 읽기만이면 `PGOPTIONS='-c default_transaction_read_only=on' psql -X`. 접속 방법은 Auth Proxy + psql 만이다(`docs/access-log-review.md` '접속 규칙', Studio 는 접속지가 남지 않아 쓰지 않음). 2026-12-08 #217 에서 세션이 이 규칙을 보지 않고 Studio 를 권해 운영자가 Studio 로 집계를 돌렸다 — 운영자에게 접속 방법을 안내하기 전에 그 '접속 규칙' 을 읽는다. 2026-12-07 에 전환 런북 4단계 블록을 통째로 붙여 복원 명령이 함께 돌았다(파일이 없어 실패, 변경 없음, `docs/access-log-review.md` 점검 기록).
  - `/security-review` 가 `origin/HEAD...` 를 못 찾고 멈추면 `git remote set-head origin dev`(PR 기준 브랜치) 뒤 다시 부른다(클론에 `origin/HEAD` 가 없을 수 있다, #220).
  - 세션의 GitHub 경로는 원격 브랜치 지우기(`DELETE git/refs/heads/…`)를 403 으로 막는다. 머지된 브랜치는 사용자가 GitHub 화면에서 지운다(2026-12-09).
  - `.claude/` 아래 문서(규칙·스킬)만 고쳐도 `human-gate` 가 사람 승인을 요구한다. 설계·계획에 그런 수정이 들어가면 그때 사용자에게 승인 버튼이 필요하다고 말해 둔다(#119).
  - 단위 시험(`npm test`)이 읽는 순수 모듈(`src/lib/*.ts` 중 시험 대상)은 다른 모듈을 import 하지 않는다.
