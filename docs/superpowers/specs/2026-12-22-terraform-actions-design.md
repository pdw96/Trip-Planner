# Terraform 적용을 GitHub Actions 로 — #300

상태: 사용자 승인(2026-12-22). 사용자가 고른 것: 승인 두 번, 범위 '가'. 공개 저장소 유지는 Claude 의 추천을 담은 이 문서의 승인으로 정했다.

## 1. 왜

- 지금은 `.tf` 를 고친 PR 이 머지돼도 인프라는 그대로다. 운영자가 Cloud Shell 에서 `init → plan → apply` 를 쳐야 바뀐다. 적용을 잊거나 순서가 틀릴 수 있다.
- #292 에서 정한 "사람이 콘솔에서만 할 수 있는 것 빼고 모두 Terraform" 의 세 번째 단계다.
- 사용자가 물은 것: 비밀이 샐 우려를 원천적으로 막을 수 있는가. 0 으로는 만들 수 없지만, **승인을 누르기 전에는 열쇠가 하나도 나오지 않게** 한다.

## 2. 목표·비목표·실패 조건

목표
- `infra/vercel/`(프로덕션 Vercel 설정)과 `infra/staging/`(시험 서버)의 plan·apply 를 Actions 가 돌린다. 운영자는 승인 버튼만 두 번 누른다.
- GitHub 에 비밀 값과 키 파일을 저장하지 않는다. GCP·Vercel 모두 실행 때마다 받는 짧은 증명서(OIDC)로 붙는다.
- plan 을 돌리는 신원은 아무것도 바꾸지 못한다.
- Cloud Shell 적용은 두 루트의 비상 절차로 README 에 남는다.

비목표
- `infra/`(회원 DB·권한)와 `infra/github/`(저장소 규칙)를 Actions 로 옮기기. 앞의 것은 회원 DB 에 닿는 길을 바꿀 수 있는 권한이, 뒤의 것은 이 승인 규칙 자체를 바꿀 수 있는 권한이 필요하다(§3). 3월 보안 점검 뒤 #205 에서 다시 본다.
- PR 에서 plan 돌리기(§3). `infra/` 를 PR 에서 plan 하는 것은 #204 에 남는다.
- 적용 뒤 Redeploy 자동화. 환경 변수는 새 배포부터 들어가므로 지금처럼 운영자가 Redeploy 한다. 요약에 그렇게 적는다.
- `human-approved` 라벨을 Environment 승인으로 바꾸기(#203).

실패 조건(돌아가도 실패)
- 승인 없이 비밀을 읽거나 Vercel·GCP 권한을 얻을 길이 있다. PR·작업 브랜치의 코드가 열쇠를 얻는다.
- 승인한 plan 과 다른 것이 적용된다. 지우기가 승인 화면까지 온다. 시험 서버의 적용이 프로덕션 값을 바꾼다.
- 공개되는 Actions 기록·요약·산출물에 비밀 값, 프로젝트 ID, 이메일이 남는다.
- Actions 신원이 DB 프로젝트의 자원·권한을 바꿀 수 있다.

## 3. 방법 비교

**범위**

| | 얻는 것 | 잃는 것 |
|---|---|---|
| **가. `infra/vercel/`·`infra/staging/` 만 (고름, 사용자 결정 2026-12-22)** | 자주 바뀌는 것을 옮기면서 DB 프로젝트에는 읽기 권한만 준다. 나머지를 옮길 때 그대로 다시 쓴다 | 이슈의 "적용은 Actions 에서만" 이 절반만 이뤄진다 |
| 나. 네 루트 모두 | 업계에서 흔한 최종 모습 | 회원 DB 와 승인 규칙을 바꿀 수 있는 권한이 Actions 에 생긴다(아래). 사람이 코드를 읽지 않는 지금은 이르다 |

'나' 를 다시 검토한 결과(2026-12-22, 사용자 요청)

- **`infra/github/`: 열쇠를 저장하지 않는 길은 있다.** ① GitHub App 의 workload federation(2026-12-18 공개 미리보기): 개인 키 없이 OIDC 로 앱 권한을 받고 `environment` 까지 조건에 넣을 수 있다. 다만 앱의 소유자가 조직이어야 하는데 이 저장소는 개인 계정 소유다. ② 앱의 개인 키를 GCP KMS 에 서명 전용으로 두기: GitHub 문서가 권하는 보관 방식이고 개인 계정에서도 된다. 그래도 옮기지 않는 이유는 열쇠의 보관이 아니라 권한이다. 규칙(ruleset)과 Environment 를 바꾸는 권한이 같은 `administration: write` 라 승인 장치만 빼고 줄 수 없다(GitHub 권한 표).
- **`infra/`: 소유자 권한까지는 필요 없다.** 줄 수 있는 역할을 IAM 조건(`modifiedGrantsByRole`, 10개까지)으로 묶을 수 있다. 그래도 이 루트는 DB 사용자, 앱 서비스 계정의 DB 접속 역할, 그 계정을 빌릴 수 있는 신원(WIF)을 관리하므로 묶은 권한으로도 회원 DB 에 닿는 길을 만들 수 있다(Claude 해석). 승인할 때만 잠깐 권한을 주는 Privileged Access Manager 는 조직 수준 서비스 에이전트만 쓰는데 이 GCP 프로젝트는 조직이 없다.
- 읽기만 하는 plan 을 `infra/` 에 더하면(#204) 적용을 잊은 것을 알아챌 수 있어, '나' 의 이점 가운데 큰 쪽을 위험 없이 얻는다. 이 설계가 돈 뒤에 이어서 한다.

**승인 횟수**

| | 얻는 것 | 잃는 것 |
|---|---|---|
| **두 번: plan 앞, apply 앞 (고름, 사용자 결정 2026-12-22)** | 승인 전에는 열쇠가 나오지 않는다 | 한 번 더 누른다 |
| 한 번: apply 앞 | 간단하다 | 머지만 되면 plan 이 비밀을 읽는다 |

**Vercel 에 붙는 길**

| | 얻는 것 | 잃는 것 |
|---|---|---|
| **OIDC 정책 (고름, Claude 판단)** | 저장할 토큰이 없다. 이 프로젝트로만 좁히고, plan 은 읽기만 준다. provider 문서가 자동화에 권하는 방식이다(5.32.2 부터, 지금 5.33.3) | 정책이 주는 권한 묶음이 우리 자원을 다 덮는지 실제로 봐야 한다(§7 의 1) |
| 팀 토큰을 보관함에 저장 | 되는 것을 이미 안다 | 팀 전체를 바꿀 수 있는 열쇠가 상시로 생기고 때마다 바꿔야 한다 |

OIDC 로 안 되는 자원이 나오면 토큰 방식으로 몰래 돌아가지 않고 사용자에게 다시 묻는다.

**plan 을 언제**: 업계는 보통 PR 에서 돌린다. 여기서는 두 루트의 plan 이 보관함의 비밀을 열고, PR 코드는 세션이 고칠 수 있다. plan 은 그 코드를 실행하므로 머지 뒤 승인을 받고 돌린다.

**저장소**: 공개로 둔다. 비공개면 Free·Pro·Team 요금제에서 필수 승인자를 쓸 수 없다(GitHub 문서). 비공개로 바꾸려면 승인을 다른 곳(예: GCP Cloud Build)에서 받도록 이 설계를 다시 한다.

## 4. 사용자가 겪는 흐름

```
머지 (프로덕션 Vercel 설정 = main, 시험 서버 = dev)
  → 준비: 무엇을 고친 머지인지 요약에 적음 (열쇠 없음)
  → 멈춤, 승인 ①
  → plan: 바뀌는 것을 요약에 적음
       바뀌는 것 없음 → 끝 (승인 ② 없음)
       지우기·허용 안 된 변경 → 빨간불로 멈춤 (승인 ② 없음)
  → 멈춤, 승인 ②
  → apply: 승인한 plan 그대로 → 다시 plan 해서 남은 차이 0 확인
  → 요약: "적용됨. Vercel 에서 Redeploy 해야 들어갑니다"
```

- 두 루트의 파일이 바뀐 머지에서만 돈다. 평소 앱 출시에는 나오지 않는다. 다시 돌리거나 남은 차이를 볼 때 손으로 시작할 수도 있다(`workflow_dispatch`).
- **시험 서버는 `dev` 머지 때 돈다.** 시험 서버는 `dev` 를 따라가므로 출시까지 기다리면 꺼 둔 기능(`<이름>_DEV=1`)을 출시 전에 시험할 수 없다. `dev` 의 `infra/staging/` 은 사람 라벨 없이 들어오지만(통제면 아님) 승인 ① 전에는 열쇠가 나오지 않는다.
- 요약의 모양(값은 적지 않는다):

  ```
  프로덕션 Vercel 설정 — 바뀌는 것 1개
  - 고침: 프로덕션 환경 변수 KAKAO_REST_API_KEY (비밀, 새 판을 보냄)
  지우는 것 없음
  ```

- 세션이 실행 링크와 plan 요약을 채팅으로도 알려 준다. 승인은 사용자만 누른다. 세션이 승인을 부르지 않는다는 규칙을 CLAUDE.md '하지 않는 것' 에 더한다.
- 프로덕션 새 환경 변수가 필요한 앱 코드는 변수가 없어도 빌드·동작이 깨지지 않게 만든다. `main` 머지 때 앱 배포와 이 흐름이 동시에 시작돼, 첫 배포는 옛 환경 변수를 품는다. 적용 뒤 Redeploy 로 들어간다.

## 5. 만드는 것

### 5.1 워크플로 `.github/workflows/terraform.yml`

- 시작: `push`(`main` 의 `infra/vercel/**`, `dev` 의 `infra/staging/**`)와 `workflow_dispatch`(고르는 것은 브랜치뿐: `main` 이면 `vercel`, `dev` 면 `staging`. 다른 브랜치면 돌지 않는다). `pull_request` 로는 시작하지 않는다.
- 저장소 변수 `TERRAFORM_ACTIONS` 가 `on` 일 때만 돈다. 처음 설정(§7)이 끝나기 전의 머지에서 돌지 않게 한다. **없는 Environment 를 부르면 GitHub 가 보호 규칙 없이 만들어 버리므로** 필요하다.
- 작업 셋: `prepare`(열쇠 없음) → `plan`(Environment `terraform-<루트>-plan`) → `apply`(Environment `terraform-<루트>-apply`). 휴대폰 승인 화면에 Environment 이름이 보여 어느 단계인지 알 수 있다.
- 권한은 `contents: read`, `plan`·`apply` 에만 `id-token: write`. 외부 액션은 커밋 SHA 로 고정하고 `npm install` 을 하지 않는다. 체크아웃은 `persist-credentials: false`.
- `plan`·`apply` 는 열쇠를 받기 전에 본다.
  - 그 루트가 브랜치의 최신 커밋과 같은가. 다르면 "더 새 실행을 쓰세요" 로 멈춘다(오래 기다린 옛 실행이 설정을 되돌리지 않게).
  - 코드가 허용 목록 안에 있는가(`.github/scripts/`, 통제면이라 `dev` 에서도 사람 확인). 금지 목록으로는 부족하다: 검토에서 내장 자원 `terraform_remote_state` 의 `http` 방식으로 plan 도중 값을 밖으로 보낼 수 있음을 재현했다.
    - 루트마다 쓸 수 있는 `resource`·`data`·`ephemeral` 종류를 이름으로 적고 나머지는 거절한다. `module`·`provisioner`·`.tf.json` 도 거절한다. 보관함 값은 `ephemeral` 로만 읽는다(`data` 로 읽으면 다른 칸에 끼워 보낼 수 있다).
    - 종류만 보면 모자란다(구현 리뷰에서 재현, 2026-12-22): 허용한 `ephemeral` 끼리도 비밀을 남의 프로젝트로 가는 요청 이름에 끼우거나, 조건으로 한 글자씩 물어 오류 문구로 공개 기록에 찍을 수 있다. 그래서 `ephemeral` 은 `secrets.tf` 에서만 쓰고 그 파일도 해시로 고정한다. 판 번호는 빼고 세어, 비밀을 바꾸는 PR 은 해시를 고치지 않아도 된다.
    - `terraform`·`provider`·`backend` 블록은 `versions.tf` 에만 두고 그 파일과 lock 파일의 해시를 고정한다. provider 의 접속 주소를 바꿔 자격을 다른 곳으로 보내는 길을 막는다.
- plan 파일은 비밀 값은 없지만 프로젝트 ID·이메일이 있다. 공개 저장소의 산출물(artifact)은 남이 받을 수 있으므로 쓰지 않는다. 상태 버킷 `plans/<루트>/` 에 두고, `sha256` 을 작업 출력으로 넘겨 `apply` 가 같은 파일인지 확인한다. 버킷이 지운 파일도 옛 판으로 남기므로 `plans/` 에 하루 뒤 옛 판까지 지우는 수명 규칙을 건다.
- 상태가 그사이 바뀌었으면 Terraform 이 저장한 plan 을 거절한다. apply 는 상태를 잠근다. plan 은 상태에 쓰지 못하는 신원이라 잠그지 않는다(`-lock=false`).
- Terraform 원문 출력은 파일로만 보낸다. 기록에는 요약만 남긴다. 실패하면 오류 부분만 내보내고, 값 파일의 프로젝트 ID·팀 ID·버킷 이름·이메일은 미리 가린다(`add-mask`).

### 5.2 plan 판정 `.github/scripts/terraform-plan.mjs` (시험 포함)

`terraform show -json` 을 읽어 요약을 만들고 허용 목록으로 판정한다. 목록에 없는 것은 모두 멈춘다.

| 루트 | 허용 |
|---|---|
| `vercel` | `vercel_project_environment_variable` 만들기·고치기, `vercel_project`·`google_apikeys_key` 고치기 |
| `staging` | `vercel_project_environment_variable` 만들기·고치기, `google_apikeys_key` 고치기 |

- 지우기·지우고 다시 만들기·관리에서 빼기는 어느 루트에서도 멈춘다. 꼭 필요하면 운영자가 비상 절차로 한다.
- 아래가 바뀌면 "운영자가 Cloud Shell 에서 적용" 이라고 적고 멈춘다. 권한으로도 막힌다(§5.3). 모두 거의 바뀌지 않는 것들이다.
  - `infra/staging/` 의 DB 프로젝트 자원(시험 DB, 서비스 계정, 권한, WIF)과 시험 환경 자체(`vercel_custom_environment`)
  - `infra/vercel/` 의 오류 알림 모니터 둘(`vercel_custom_monitor`)
- 종류와 동작만 보지 않고 값도 본다. 시험 서버 쪽은 이 프로젝트의 `staging` 환경만 가리켜야 하고 `target`(프로덕션·미리보기·개발)이 있으면 멈춘다. 프로덕션 쪽은 `target` 이 `production` 하나여야 한다. 비밀 값을 `sensitive = false` 로 보내는 것도 멈춘다. `vercel_project` 의 옛 `environment` 칸은 이 검사를 지나지 않고 환경 변수를 만들고 지우므로 쓰면 멈춘다.
- 요약에는 동작, 어느 환경인지, 자원 주소, 바뀌는 칸 이름만 적는다. 있던 값이 없어지는 칸은 `(비움)` 으로 적는다. 값은 읽어도 내보내지 않는다.

### 5.3 신원과 승인 규칙 — 새 루트 `infra/actions/` (운영자가 Cloud Shell 에서만 적용)

Actions 에 맡긴 열쇠를 한 폴더에 모은다. 승인 규칙이 열쇠보다 먼저 만들어지는 순서를 코드(`depends_on`)로 지킬 수 있다. 적용에는 1일짜리 GitHub·Vercel 토큰과 운영자의 Google 로그인이 필요하다(지금 절차와 같다). Actions 는 이 폴더를 적용하지 않는다.

**Environment 넷**: `terraform-vercel-plan`·`terraform-vercel-apply`(브랜치 `main` 만), `terraform-staging-plan`·`terraform-staging-apply`(브랜치 `dev` 만). 모두 필수 승인자 = 사용자(`222007398`), 관리자 우회 끔, 자기 승인 금지 끔(실행이 사용자 계정으로 기록돼 켜면 승인할 수 없다).

**GCP**: Workload Identity 풀 `github` 를 앱의 `vercel` 풀과 따로 만든다. 저장소 번호 `1459232299`, 소유자 번호 `222007398`, 이 워크플로 파일, Environment 와 브랜치의 짝이 모두 맞는 토큰만 받는다. `sub` 모양에 기대지 않고 `environment` 등을 속성으로 옮겨 쓴다(이 저장소는 2026-07-15 뒤에 만들어 `sub` 에 번호가 든 새 형식이다, GitHub 문서). 서비스 계정은 Environment 마다 하나씩 넷이고 키는 만들지 않는다.

| 권한 | plan 계정 | apply 계정이 더 갖는 것 |
|---|---|---|
| 상태 버킷 | 자기 루트의 상태·값 파일 읽기, `plans/<루트>/` 쓰기 | 자기 루트의 상태 쓰기 |
| DB 프로젝트 | 자기 루트가 읽는 설정만(인스턴스·WIF 풀·서비스 계정, 시험 쪽은 DB 목록·DB 사용자 이름·IAM 정책도), API 할당량 쓰기 | 없음 |
| 지도 프로젝트 | API 키 읽기 | API 키 고치기 |
| 보관함 | 자기 루트의 비밀만(§5.4) | 같음(apply 도 다시 읽는다) |

- DB 로그인, 로그, 회원 접속기록 버킷, 서비스 계정 가장, IAM 쓰기 권한은 주지 않는다. `roles/viewer` 같은 넓은 역할을 쓰지 않는다.
- 구현하며 정한 것: WIF 풀·provider 설정 읽기는 읽기 전용 기본 역할 `roles/iam.workloadIdentityPoolViewer` 로 준다(그 권한 이름은 모양이 달라 사용자 정의 역할에 넣는 표기를 확인하지 못했다). Vercel 정책의 쓰기 권한이 정한 것과 다르면 `infra/actions/` 적용이 오류로 멈춘다.
- 보관함 권한은 비밀마다 따로 주는 사용자 정의 역할이다(`versions.get` + `versions.access`). provider 가 판 정보를 먼저 읽어 `secretAccessor` 만으로는 부족하다(provider 소스 확인).
- 버킷 권한은 이름 앞부분 조건으로 나눈다. `terraform init` 이 객체 목록을 읽어(소스 확인) 목록 권한은 버킷 전체에 준다. 상태 버킷은 Terraform 이 관리하지 않으므로 이름을 변수로 받고, 균일한 접근을 쓰는지 적용 전에 확인한다.
- 서비스 계정을 빌린 기록은 지금 필터대로 접속기록 버킷(400일 잠금)에 남는다. 실행마다 몇 줄이라 그대로 두고 `docs/access-log-review.md` 에 정상 모양을 적는다.

**Vercel**: OIDC 정책 넷(Environment 마다 하나). 저장소·브랜치·Environment·워크플로가 맞는 증명서만 받고, 이 프로젝트로만 좁힌다. plan 정책은 읽기 권한만(`read:team` 포함), apply 정책은 필요한 쓰기만. 토큰 수명은 기본 10분. 정책은 "명령" 을 골라 권한이 정해지므로, 실제로 열리는 권한(Scopes enabled)을 보고 고른다. 

정책이 줄 수 있는 권한(2026-12-22 사용자가 Vercel 화면에서 모든 명령을 고르고 읽음, 저장하지 않음):
- `read-write:project`, `read-write:domain`, `read-write:project-env-vars-production`, `read-write:project-env-vars-non-production`, `read:team`, `read:alerts`, `read:monitoring` 이 있다. 환경 변수 쓰기가 프로덕션과 그 밖으로 나뉜다.
- **프로덕션 환경 변수 쓰기만 따로 받을 수는 없다**(2026-12-22 처음 적용이 postcondition 으로 멈춘 뒤 사용자가 화면에서 확인): `env add`·`env update`·`env rm` 의 production 명령이 모두 `read-write:project-env-vars-production` 과 `-non-production` 을 함께 준다. 그래서 프로덕션 apply 의 쓰기는 `read-write:project` 와 이 둘, 모두 셋이다. **사용자가 받아들였다(2026-12-22)**: 더 강한 열쇠가 덜 중요한 쪽까지 닿는 것이고, 프로덕션 루트의 plan 판정이 `production` 아닌 대상을 멈춘다. 고르지 않은 것: 프로덕션 환경 변수를 Cloud Shell 에 남기기(자동화의 이점이 거의 없다), 토큰 저장(팀 전체 범위라 더 넓다).
- **시험 주소(`vercel_project_domain`)는 Terraform 관리에서 뺐다**(2026-12-22 첫 실행 뒤 사용자 결정). provider 가 주소를 읽을 때 부르는 `GET /v6/domains/{domain}/config` 가 시험 쪽 plan 신원에게 `not_found` 로 답해 plan 이 모두 멈췄다. 권한 부족으로 보이지만(Claude 짐작) Vercel 문서에는 이 호출에 필요한 권한도, 명령마다 주는 권한의 표도 없다. `alias list`·`inspect`·`ls` 는 `read:domain` 을 주지 않는다(사용자가 화면에서 확인). 고르지 않은 것: `read-write:domain` 주기(시험 쪽 열쇠가 필요 이상으로 세진다), `-minimal-refresh`(시험 서버의 모든 설정에서 밖에서 바뀐 것을 놓친다). 방법은 `infra/README.md` '시험 주소'.
- 알림은 읽기뿐이라 모니터를 고칠 수 없다. 모니터 변경은 비상 절차(1일 토큰)로 한다.
- 시험 서버 apply 에는 환경 변수 non-production 쓰기만 주고 `read-write:project` 는 주지 않는다. 시험 쪽 열쇠로는 프로덕션 환경 변수와 프로젝트 설정을 바꿀 수 없다.
- 실제 실행으로 확인할 것(Claude 해석): 사용자 지정 환경 `staging` 이 non-production 에 드는지, 모니터 읽기가 `read:alerts` 로 되는지(된다 — 2026-12-22 `main` 첫 실행). 안 되면 넓은 권한으로 바꾸지 않고 멈춰서 사용자에게 묻는다.

### 5.4 비밀과 값

- 새 보관함 둘(`infra/secrets.tf`, 서울, 지우기 막음): `vercel-staging-GOOGLE_MAPS_SERVER_KEY`, `vercel-staging-STAGING_LOGIN_PASSWORD`. 개당 월 $0.06, **모두 월 약 $0.12 가 계속 든다.**
- 프로덕션 루트는 `vercel-production-*` 11개를, 시험 루트는 위 둘과 프로덕션과 같은 값 4개(카카오·네이버 둘·공공데이터)를 읽는다.
- `infra/staging/` 은 비밀을 `TF_VAR_` 로 받던 것을 보관함에서 읽게 바꾼다. 비밀마다 판 번호를 두되 처음 번호가 모두 지금의 `secrets_version`(1, 처음 설정 때 운영자 파일에서 확인)과 같아 첫 plan 은 바뀜이 없어야 한다. `BETTER_AUTH_SECRET` 은 지금처럼 새로 만드는 값이라 자기 번호를 따로 둔다.
- 함께 쓰는 4개의 판 번호가 두 루트에서 다르면 CI 가 실패하게 시험을 둔다. 비밀을 바꿀 때는 한 PR 로 둘을 올리고, 시험 서버(`dev` 머지)와 프로덕션(출시) **둘 다 적용된 뒤에** 옛 판을 없앤다. 먼저 없애면 시험 서버의 모든 plan 이 멈춘다.
- Secret Manager 읽기 감사(`DATA_READ`)를 `infra/` 에서 켠다. 누가 언제 어느 비밀을 읽었는지 `default-seoul` 에 30일 남는다(값은 남지 않는다).
- 값 파일(`terraform.tfvars`)은 비밀은 아니지만 저장소에 적지 않는 이름들이다. 상태 버킷 `vars/` 에 한 번 올려 Actions 와 비상 절차가 함께 쓴다.
- GitHub 저장소 시크릿 칸에는 연결에 쓰는 이름(WIF provider, DB 프로젝트, 상태 버킷)만 두고, `infra/actions/` 가 넣는다(손으로 넣지 않는다). 비밀이 아니지만 기록에서 가려지게 이 칸을 쓴다. 이것만으로는 아무것도 열 수 없다.

### 5.6 문서

- `infra/README.md`: 두 루트의 평소 절차를 이 흐름으로, 지금 Cloud Shell 절차는 비상 절차로 줄인다(그때는 지금처럼 1일짜리 Vercel 토큰을 만든다). 처음 설정(§7)과 '비밀 바꾸기' 를 고친다.
- `docs/access-rights.md`: 새 신원 넷·보관함 읽기·Vercel 정책 넷·Environment 승인자. `docs/production-access.md`: 보관함과 Vercel 줄, '남는 것'.
- "세션·CI 에는 GCP 자격이 없다"·"읽을 수 있는 것은 운영자뿐" 이라고 적은 주석과 문서를 모두 고친다.
- CLAUDE.md: 승인 버튼은 사용자만, 머지 뒤 실행을 지켜보고 요약을 알리는 일. `docs/status.md`: 다음 할 일.
- `.github/workflows/ci.yml` 에 새 루트의 `validate` 를 더하고, §5.1 의 허용 목록 검사도 PR 에서 미리 돌린다. 새 스크립트 시험은 기존 `.github/scripts/*.test.mjs` 에 함께 돈다.
- #204·#205 본문에 남은 범위를 적는다.

## 6. 남는 위험

- **Vercel apply 권한은 여전히 강하다.** 프로젝트의 환경 변수와 설정을 바꿀 수 있고, 그것으로 앱의 동작을 바꾸면 회원 DB 에도 간접으로 닿는다. 저장된 토큰은 없지만, 승인 두 번을 지난 실행에는 10분짜리 권한이 생긴다. 시험 서버 쪽 apply 는 프로덕션 환경 변수를 바꿀 권한이 없고(§5.3), §5.2 의 판정이 한 번 더 막는다.
- 시험 서버 쪽 신원은 지도 프로젝트의 키를 읽고 고칠 수 있어 프로덕션 지도 키에도 닿는다(키마다 권한을 나눌 수 있는지 확인하지 못했다). 회원 데이터가 아니라 지도 요금·기능의 위험이고, §5.1 의 허용 목록과 승인이 막는다(받아들임, Claude 판단).
- 승인한 코드가 나쁘면 막지 못한다. 사용자는 코드를 읽지 않으므로 AI 리뷰와 §5.1 의 검사가 거른다. 그래서 승인 ② 앞의 요약은 코드가 아니라 실제 plan 에서 만든다.
- 세션이 승인할 수 없다는 것은 Claude GitHub 앱에 Deployments 쓰기가 없다는 데 기댄다(2026-12-04 운영자 확인, #203). 앱이 그 권한을 새로 요청하면 승인하지 않는다. 처음 설정 때 한 번 더 확인한다.
- 사용자의 GitHub·Google 계정을 빼앗기면 막지 못한다. 두 계정의 2단계 인증이 전제다.
- 액션·provider 가 공급망에서 바뀌는 것은 SHA·lock 고정과 Dependabot PR 리뷰로만 막는다.
- 회원 데이터 처리와 처리방침은 바뀌지 않는다.

## 7. 순서

1. **Vercel 정책이 되는지 먼저 본다.** 2026-12-22 확인: 모니터 고치기만 빠지고 나머지는 된다(§5.3).
2. **코드 PR → `dev` → 출시 PR → `main`.** `.github/`·`infra/` 를 건드려 두 PR 모두 `human-approved` 가 필요하다. 스위치가 꺼져 있어 아무것도 돌지 않고, 앱도 다시 빌드되지 않는다.
3. **처음 설정(운영자, 한 번, 명령은 README 에 그대로 준다).**
   1. `infra/` 적용(보관함 둘·감사 설정). 보관함에 값 둘, 상태 버킷에 값 파일 둘과 `plans/` 수명 규칙.
   2. `infra/actions/` 적용(Environment → 신원 → 정책). GitHub 설정에서 승인자·우회 끔·브랜치를 눈으로 확인한다.
   3. 변수 `TERRAFORM_ACTIONS=on`(시크릿 칸의 이름들은 2 가 넣는다).
4. **첫 실행(손으로 시작).** 두 루트 모두 승인 ① 뒤 "바뀌는 것 없음" 이어야 한다. 아니면 적용하지 않고 원인을 본다.
5. **한 바퀴 확인.** 시험 서버의 해 없는 변경 하나(예: 환경 변수 설명)로 승인 ② 와 적용까지 돌린다. 승인 알림이 휴대폰에 오는지 본다(내가 시작한 실행에도 오는지는 문서로 확인하지 못했다). 공개 기록에 ID·이메일이 없는지 세션이 읽는다.
6. 권한 기록·README 를 결과대로 고치고 #300 을 닫는다.

되돌리기: `TERRAFORM_ACTIONS` 를 끄면 멈추고 Cloud Shell 절차로 돌아간다. `infra/actions/` 의 정책과 신원을 지우면 열쇠도 사라진다.

부산 여행(12/31) 전에 끝나지 않아도 된다. 첫 실행은 바뀌는 것이 없어 서비스에 영향이 없다.

## 8. 만드는 사람에게 맡기는 것

- 파일 나누기, 역할·변수 이름, 요약 문장, 시험 모양. 상태 버킷 객체를 옮기는 도구.
- 사용자 정의 역할과 Vercel 정책의 정확한 권한 목록. provider 소스와 화면으로 뽑고, 첫 실행에서 모자란 것만 더한다.
- IAM 조건식 문법. 실제 GCP 는 세션에서 시험할 수 없으므로 운영자의 첫 실행이 확인이다.
