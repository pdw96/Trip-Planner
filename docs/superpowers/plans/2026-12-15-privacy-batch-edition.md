# 처리방침 개정 모아 내기 (#276) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 처리방침이 필요한 기능을 꺼 둔 채 머지하고, 개정할 것을 모음 이슈에 모았다가 한 판으로 내는 방식을 규칙·상태 문서·모음 이슈에 정한다.

**Architecture:** 코드 변경 없음. 판 표지 장치(`src/lib/privacy-versions.ts`)를 그대로 쓰고, 규칙 파일·상태 문서가 모음 이슈를 가리킨다.

**Tech Stack:** Markdown, `gh api`(REST)

**Spec:** `docs/superpowers/specs/2026-12-15-privacy-batch-edition-design.md`

## Global Constraints

- 모음 이슈 제목: `처리방침 다음 판에 실을 것`, 라벨 `enhancement`, 본문 끝에 Claude Code 꼬리말.
- 첫 항목: #258 서비스 이름·#274 자기 도메인(끌 수 없는 변경 — 이 둘을 내는 PR 이 판을 낸다).
- `CLAUDE.md` 는 고치지 않는다. 코드 파일은 고치지 않는다.
- `.claude/rules/privacy-policy.md` 를 고치므로 PR 에 `human-approved` 라벨이 필요하다(Claude 가 붙이지 않는다).

## Review Focus

- 규칙의 '묶지 않는 것'이 기존 첫 줄("처리방침과 실제가 어긋나면 같은 PR 이나 바로 뒤 PR 로 개정한다")과 부딪히지 않는지 — 이미 어긋난 것은 여전히 바로 고친다.
- 기존 규칙 "새 칸·새 외부 서비스…를 바꾸면 처리방침 새 판을 같은 PR 이나 바로 뒤 PR 로 낸다"가 새 방식과 모순되지 않게 고쳐졌는지(꺼 둔 기능은 예외).
- `docs/status.md` 에 #276 '설계 전' 같은 낡은 말이 남지 않는지.
- 꺼 둔 기능의 입구가 화면에 보이면 안 된다는 조건이 규칙에 있는지.
- 판을 낸 PR 이 모음 이슈에서 실은 항목을 지우는 단계가 규칙에 있는지.

---

### Task 1: 모음 이슈 만들기

- [ ] **Step 1:** `gh api repos/pdw96/trip-planner/issues -f title=… -f body=… -f 'labels[]=enhancement'` 로 만든다. 본문: 무엇을 왜(#276 한 줄), 방식 요약(설계 문서 링크), 목록 칸 형식(`- [PR 링크] 머지 날짜 · 표지/본문에서 바꿀 곳 · 불리한 변경 여부`), 첫 항목 #258·#274.
- [ ] **Step 2:** 응답의 이슈 번호를 기록한다(Task 2·3 에서 `#N` 으로 씀).

### Task 2: 규칙과 상태 문서

**Files:** Modify `.claude/rules/privacy-policy.md`, `docs/status.md`

- [ ] **Step 1:** 규칙 첫 문단·첫 항목을 고친다: 이미 어긋난 것은 바로 고친다. 새 기능은 새 표지를 더해 꺼 둔 채(동작·입구 없음) 머지하고 모음 이슈 #N 에 한 줄을 더한다. 끌 수 없는 변경(본문에 적힌 이름·주소 등)은 그 PR 이 판을 낸다. 새 판은 꺼 둔 기능이 필요해졌을 때·두세 개 모였을 때 제안하고 사용자가 정한다. 불리한 변경이 섞이면 판 전체 7일 공지. 판을 낸 PR 은 실은 항목을 모음 이슈에서 지운다. 설계 문서 경로를 적는다.
- [ ] **Step 2:** `docs/status.md` B 줄의 "#276(설계 전)" 문장과 '처리방침' 줄을 모음 이슈 #N 으로 바꾸고, '동시에 돌릴 때' 줄에 "꺼 둔 채 머지하는 기능 PR 은 처리방침 PR 이 아니다"를 반영한다.
- [ ] **Step 3:** `npm run lint > /tmp/claude-0/s/806554572008/scratchpad/lint.txt; echo $?` → `0`. `npm run typecheck` → 0.
- [ ] **Step 4:** 커밋(`#276`), `git fetch origin main` 뒤 `riskyFiles` 로 `.claude/rules/privacy-policy.md` 가 위험 경로로 잡히는지 본다.

### Task 3: PR

- [ ] **Step 1:** push, draft PR(`Closes #276`, 맨 위 "사람 확인 필요": `.claude/` 규칙 변경). `/code-review` → draft 해제 → Codex 결과 → 사용자 라벨 → 머지.
