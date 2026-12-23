# 사람 승인을 버튼과 전용 앱으로 구현 계획 (#203)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 GitHub 의 Approve 를 눌러야만 승인이 필요한 PR 이 머지되고, 그 통과 신호는 전용 앱만 보낼 수 있게 한다.

**Architecture:** `human-gate.yml` 에 작업 셋(`judge`→`approve`→`report`)을 옛 작업 옆에 세운다. 판정은 새 스크립트 `human-gate-app.mjs` 가 맡고, 통제면·위험 경로 목록은 `human-gate.mjs` 것을 그대로 쓴다. 시험이 끝나면 ruleset 의 필수 검사를 앱 번호로 바꾸고 옛 작업을 지운다.

**Tech Stack:** GitHub Actions, Node 26(의존성 없음), `actions/create-github-app-token` v3.5.0, Terraform 1.17.3(provider github 6.13).

**Spec:** `docs/superpowers/specs/2026-12-22-human-gate-approval-design.md`(사용자 승인 2026-12-23)

## Global Constraints

- 상태 이름은 `human-gate/main`·`human-gate/dev` 둘뿐. 기준 브랜치가 정확히(대소문자까지) `main`·`dev` 일 때만 남긴다. 이 비교는 JS 에서 한다(워크플로 식은 대소문자를 구분하지 않는다).
- 승인자 `222007398`, Environment `human-approval`·`human-gate-app`, 저장소 변수 `HUMAN_GATE_APP` = `on`.
- 앱 토큰은 `statuses: write` 만, 상태를 보내는 단계에만 준다. 새 작업의 `GITHUB_TOKEN` 은 읽기만.
- PR 의 코드를 실행하지 않는다. `npm install`·캐시 없음(`package-manager-cache: false`). 체크아웃은 `persist-credentials: false`. 외부 액션은 커밋 SHA 고정.
- 모르거나 실패하면 상태를 남기지 않거나 다시 묻는다(막는 쪽).
- 옛 작업 `human-gate` 는 Task 7 전까지 한 글자도 바꾸지 않는다.

## Review Focus

- 승인 뒤 같은 실행을 다시 돌려 거절 → 앞 승인이 아니라 마지막 결정(거절)을 따라 다시 묻는다. (Task 1)
- Environment 가 승인자 없이 만들어져 `approve` 가 저절로 성공 → `report` 가 승인 기록이 없는 것을 보고 통과를 보내지 않는다. (Task 1·2. 설계 §5.1 의 `report` 에 기록 확인을 더한 것)
- 실행이 뒤바뀌어 옛 커밋을 판정함 → 상태도 승인 요청도 만들지 않는다. (Task 2)
- 강제 push 로 옛 커밋을 가져올 수 없음 → 오류로 끝나지 않고 다시 묻는다. (Task 2)
- 파일 이름에 줄바꿈이 든 PR → 작업 출력(`GITHUB_OUTPUT`)에 값을 끼워 넣지 못한다. (Task 2)

## Task 1: 판정 함수

**Files:** Create `.github/scripts/human-gate-app.mjs`, `.github/scripts/human-gate-app.test.mjs`.

**Interfaces — Produces:**
- `statusContext(base: string): "human-gate/main" | "human-gate/dev" | null`
- `runTitle(n: number, base: string): string` → `human-gate #12 → dev`
- `hasUserApproval(approvals: object[]): boolean`
- `findApproval({ runs, title, sameContent, jobsOf, approvalsOf }): Promise<boolean>` — `sameContent(sha)`·`jobsOf(runId)`·`approvalsOf(runId)`
- `decide({ policy, gated, approved }): { needed: boolean, state: "success" | "pending", description: string, message: string }`

- [ ] **Step 1: 실패하는 시험**
  - `statusContext`: `main`·`dev` 는 이름, `MAIN`·`Dev`·`main `·`feature`·`""` 는 `null`.
  - `hasUserApproval`: 사용자의 `human-approval` 승인만 참. 다른 사람, 다른 Environment, `rejected`·`pending`, 빈 배열은 거짓.
  - `findApproval`: 성공한 `approve` 와 기록이 있으면 참. 다른 제목·`pull_request` 이벤트·다른 내용은 읽지 않는다. 승인 뒤 거절은 거짓, 거절 뒤 승인은 참, 승인 뒤 `cancelled`·`skipped` 는 참. 같은 실행의 재시도도 끝난 시각으로 고른다. 끝난 시각이 같으면 거절 쪽. 성공인데 기록이 없으면 거짓.
  - `decide`: `dev` + 통제면 없음 → 필요 없음·`success`. `dev` + 통제면 → `pending`. `main` 은 목록이 비어도 `pending`. 승인됨 → `success`. 설명은 140자 이하.
- [ ] **Step 2:** `node --test .github/scripts/human-gate-app.test.mjs` → FAIL(모듈 없음)
- [ ] **Step 3: 구현.** 결정으로 치는 `approve` 작업은 `conclusion` 이 `success`·`failure`·`timed_out` 인 것.
- [ ] **Step 4:** 같은 명령 → PASS. 커밋.

## Task 2: 실행 부분(judge·report·status)

**Files:** Modify Task 1 의 두 파일.

**Interfaces — Produces:**
- `runJudge({ event, api, repoUrl, cwd, runUrl }): Promise<{ outputs: Record<string,string>, message: string }>` — `outputs` 는 `state`·`needed`·`description`(상태를 남기지 않을 때는 `needed: "false"` 뿐)
- `runReport({ api, runId }): Promise<{ outputs, message }>` — 승인 기록이 없으면 던진다
- `sendStatus({ event, state, description, runUrl, post }): Promise<void>` — `statusContext` 가 `null` 이면 던진다
- CLI `node .github/scripts/human-gate-app.mjs judge|report|status`

- [ ] **Step 1: 실패하는 시험**(임시 git 저장소와 가짜 `api`)
  - 기준 브랜치 `MAIN`·`feature` → `state` 없음, API 를 부르지 않는다.
  - PR 머리나 기준 브랜치가 이벤트와 다르면(세 번 읽어도) `state` 없음·`needed: "false"`.
  - `dev`: 승인된 커밋 뒤에 통제면 밖만 고침 → `success`. 통제면을 또 고침 → `pending`·`needed: "true"`.
  - `main`: 같은 커밋의 승인만 인정, 다른 커밋이면 `pending`.
  - 옛 커밋을 가져올 수 없음 → `pending`.
  - 출력 값에 줄바꿈이 있으면 쓰지 않고 던진다.
  - `runReport`: 기록 있음 → `success`, 없음 → 던짐.
  - `sendStatus`: 이벤트의 머리 커밋에 이름·상태·실행 주소를 보낸다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3: 구현.** 지난 실행은 `actions/workflows/human-gate.yml/runs?event=pull_request_target` 에 `main` 은 `head_sha`, `dev` 는 `branch`(PR 머리 브랜치)를 걸어 5쪽까지 본다. PR 머리와 옛 커밋은 스크립트가 `git fetch` 로 객체만 받는다. 앱 토큰은 `status` 만 `APP_TOKEN` 으로 읽는다.
- [ ] **Step 4:** PASS. 읽기 API 는 PR #323 의 값으로 한 번 실제로 불러 모양을 확인한다. 커밋.

## Task 3: 워크플로

**Files:** Modify `.github/workflows/human-gate.yml`. Create `.github/scripts/human-gate-workflow.test.mjs`.

**Interfaces — Consumes:** Task 2 의 CLI. 작업 출력 `needs.judge.outputs.needed`.

- [ ] **Step 1: 실패하는 시험.** 새 작업 셋의 글자에서: Environment 이름, `HUMAN_GATE_APP == 'on'`, 권한이 읽기뿐이고 `approve` 는 `{}`, 앱 열쇠(`secrets.HUMAN_GATE_APP_KEY`)는 토큰 단계에만, 토큰은 `permission-statuses: write` 만, `package-manager-cache: false`, SHA 고정, `persist-credentials: false`, `npm`·`npx`·`always()`·`continue-on-error` 없음, `run-name` 이 `runTitle` 과 같은 모양, `report` 는 `needs: [judge, approve]` 이고 `if` 가 없다.
- [ ] **Step 2:** FAIL → **Step 3: 구현**
  - 새 작업의 조건: `opened`·`synchronize`·`reopened`, 그리고 `github.event.changes.base.ref.from` 이 있는 `edited`.
  - `approve` 는 `if: needs.judge.outputs.needed == 'true'`, concurrency `human-gate-approve-<PR 번호>`(앞 것 취소).
  - `human-gate-app` 은 `deployment: false`. Task 5 의 시험 ①이 기대와 다르면 뺀다.
- [ ] **Step 4:** `.github/scripts` 시험 전부, `npm run lint` PASS. 커밋.

## Task 4: Environment 둘과 처음 설정 안내, PR 1

**Files:** Create `infra/github/environments.tf`. Modify `infra/README.md`.

- [ ] `infra/actions/environments.tf` 와 같은 모양으로 둘을 만든다. 브랜치 `dev`, `can_admins_bypass = false`, `prevent_self_review = false`. 승인자는 `human-approval` 에만.
- [ ] README 에 '사람 승인(human-gate)' 절: 연결 권한 확인, 앱 만들기, 적용(plan 예상 `create` 4), 가짜 값, 진짜 열쇠, 스위치, 열쇠 바꾸기.
- [ ] `terraform fmt -check`, `init -backend=false`, `validate`. lint·typecheck·`npm test`·게이트 시험. `/code-review`, `/security-review`.
- [ ] PR #323 본문을 구현에 맞게 고치고(맨 위 "사람 확인 필요") draft 해제 → Codex → 사용자 라벨 → 자동 머지.

## Task 5: 처음 설정(사용자)과 시험 ①~⑤

- [ ] 설계 §6 의 2 를 화면 순서대로 안내한다.
- [ ] 시험 ①은 가짜 값일 때, `deployment: false` 를 쓴 것과 쓰지 않은 것 둘 다 해 본다. ②~⑤는 설계 §6 의 3 그대로. 결과를 PR 댓글이 아니라 이슈 #203 본문에 적는다.
- [ ] 하나라도 다르면 멈추고 사용자와 다시 정한다.

## Task 6: PR 2 — 규칙 바꾸기

- [ ] `infra/github/rulesets.tf` 의 `human-gate`(15368) 둘을 `human-gate/main`·`human-gate/dev`(앱 번호)로. `docs/access-rights.md` 한 줄. PR 본문에 plan 예상.
- [ ] 적용 뒤 `require_extra_approval_for_unattributed_changes` 가 `true` 인지, 위조 상태로 머지가 막힌 채인지 본다.

## Task 7: PR 3 — 옛 문 치우기, 출시

- [ ] 옛 작업, `labeled`·`unlabeled`, 스위치, `human-gate.mjs` 의 라벨 코드와 그 시험을 지운다. `isRisky`·`isControlPlane`·`gatePolicy`·`gatedFiles`·`changedFiles` 는 남긴다(CLAUDE.md 의 확인 명령과 새 스크립트가 쓴다). `patchHash` 는 지운다.
- [ ] 설계 §5.5 의 문서를 모두 고친다. `Closes #203`. 새 버튼으로 승인받아 머지하고 출시 PR 을 연다.
