---
name: dependabot-pr
description: 'Dependabot PR 을 맡았을 때(사용자가 "Dependabot PR #N" 을 맡기거나, Dependabot PR 의 CI 실패·ignore·올림 수정을 다룰 때) 이 저장소의 처리 절차.'
---

<!-- 주 1회 Dependabot PR 을 맡을 때만 필요한 절차라 CLAUDE.md 에서 옮겼다(2026-12-03 회고, 공식 권고: 여러 단계 절차는 스킬로). 함정은 .claude/rules/github-and-deps.md. -->

# Dependabot PR

`.github/dependabot.yml` 이 주 1회(월 09:00) 새 버전 PR 을 연다(#65). 모두 위험 경로라 `human-approved` 가 필요하고, 자동 머지는 켜지 않는다. 머지는 사용자가 한다. 묶음 구성은 `.github/dependabot.yml`, 워크플로·lock·Biome·TypeScript 함정은 `.claude/rules/github-and-deps.md`(그 파일들을 열면 불러와진다). 걸어 둔 ignore 는 `docs/status.md` '알아 둘 것'.

- CI 만 보고 넣는 PR(`npm-minor-and-patch`, `actions` 묶음): 사용자가 CI 통과를 보고 라벨을 붙여 머지한다. 빨간불이면 세션에 맡긴다. 문제 패키지의 그 업데이트만 빼려면 PR 에 `@dependabot ignore <패키지> minor version`(또는 `patch version`). 범위 없는 `@dependabot ignore <패키지>` 는 그 패키지를 영영 받지 않으니 쓰지 않는다. ignore 를 걸면 `docs/status.md` 에 적고, 풀 때는 `@dependabot unignore <패키지>`.
- 그 밖(npm·Actions 큰 버전, 짝 묶음 `react`·`tailwind`·`dnd-kit`, `auth-db`, Biome): 사용자가 새 세션에 "Dependabot PR #N" 을 맡긴다. 세션은 릴리스 노트·마이그레이션 안내를 읽고, PR 브랜치에서 lint·typecheck·test·build, 화면에 영향이 있으면 브라우저 확인을 한다. `auth-db` 는 Better Auth 의 스키마 변경 요구와 `npm run db:generate` 결과(새 마이그레이션이 생기지 않는지)도 본다. Actions 큰 버전이 `human-gate.yml` 을 바꾸면 PR 에서는 main 의 옛 게이트가 돌아 새 단계가 시험되지 않으니 릴리스 노트로 바뀐 동작을 확인한다. 결과는 PR 댓글로 남긴다.
- 코드를 고쳐야 하면 Dependabot 브랜치에 push 하지 않고, 세션 브랜치에 올림과 수정을 함께 담아 새 PR 을 연다(본문에 Dependabot PR 번호. 올림이 main 에 들어가면 Dependabot PR 은 저절로 닫힌다). 스키마 변경이 필요하면 `.claude/rules/migrations.md` 를 따른다.
- Biome PR 은 Dependabot 이 `npx biome migrate --write` 를 하지 않으니 세션 브랜치에 올림과 migrate 결과를 함께 담는다(#78 → #84).
- 같은 워크플로 파일의 붙은 줄을 바꾸는 Actions PR 둘은 하나를 머지하면 다른 쪽을 Dependabot 이 리베이스하고, 그때 `human-gate` 가 라벨을 뗀다. 사용자에게 다시 붙여 달라고 알린다(#67·#68).
- 받지 않기로 하면 패키지 하나짜리 PR 은 `@dependabot ignore this major version`(또는 `this minor version`), 묶음 PR 은 패키지마다 `@dependabot ignore <패키지> major version`. `docs/status.md` 에 적는다.
