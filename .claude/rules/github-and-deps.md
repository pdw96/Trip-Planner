---
paths:
  - ".github/**"
  - "package.json"
  - "package-lock.json"
  - "biome.json"
  - "tsconfig.json"
  - "next.config.ts"
  - "vercel.json"
---

# 워크플로·의존성·도구 설정

`docs/status.md` '알아 둘 것' 에서 옮겼다. Dependabot PR 처리 절차는 `dependabot-pr` 스킬.

## GitHub Actions

- 액션은 40자리 커밋 SHA + `# vX.Y.Z` 주석으로 고정한다(#80). 저장소 설정의 "full-length commit SHA 고정 요구"가 켜져 있어 태그로 쓴 액션이 있는 워크플로는 실패한다. 새 액션도 `git ls-remote --tags` 로 확인한 SHA 로 넣는다. Dependabot 은 SHA 와 버전 주석을 함께 올린다(#269 에서 확인).
- **공개 저장소의 `pull_request_target` 은 GitHub 기본 정책이 막는다(2026-12-02 부터).** `human-gate` 는 저장소 Settings → Actions → **Policies** 의 이벤트 정책(대상 `.github/workflows/human-gate.yml` 하나)으로 돈다. 정책이 없으면 작업 0개의 `startup_failure` 로 끝나고 재실행도 안 된다. 정책 대상을 저장소 전체로 넓히면 CI(`pull_request`·`push`)가 막힌다. 새 `pull_request_target` 워크플로를 더하면 정책 대상에도 더해야 한다(사용자가 설정).
- `human-gate.yml` 은 늘 기본 브랜치(`dev`)의 워크플로와 스크립트로 돌고(`main` 으로 가는 PR 도), PR head 는 스크립트가 `git fetch` 로 git 객체로만 받는다. 단계를 더할 때 PR 쪽 파일을 실행하지 않는지 본다 — `npm install`·`node <PR 파일>` 이 붙으면 CodeQL `actions/untrusted-checkout` 이 Critical 로 올라가고 실제로도 위험하다. 지금의 같은 규칙 경고 #1 은 오탐이라 사용자가 dismiss 한다.
- `human-gate.yml` 은 앱 열쇠를 다룬다(#203): 열쇠를 받는 작업(`judge`·`report`)에는 캐시·`npm install`·PR 파일 실행을 넣지 않고, 열쇠는 토큰을 받는 단계에만 준다. 이 약속은 `.github/scripts/human-gate-workflow.test.mjs` 가 지킨다. 필수 검사는 Actions 의 작업이 아니라 앱이 남기는 상태 `human-gate/main`·`human-gate/dev` 라, 작업을 건너뛰어도 통과로 쳐지지 않는다.
- CodeQL 경고 목록은 세션 도구로 읽을 수 없다. 사용자에게 제목·링크를 받고, 규칙 원문은 같은 버전 CodeQL 번들의 `qlpacks/codeql/actions-*` 에서 읽는다.

## npm·Biome·TypeScript

- lock 은 npm 버전마다 다르게 쓰인다. 기본 브랜치 `dev`(출시로 `main` 에 그대로 간다)의 lock 은 npm 11(CI·Dependabot) 결과다. 세션 컨테이너는 npm 10 이라 lock 을 다시 쓸 때는 `npx -y npm@11 install`.
- Node 런타임(Vercel `nodeVersion`, CI·`human-gate.yml` 의 `node-version`, 지금 26)을 올릴 때 `dependabot.yml` 의 `@types/node` ignore(`>=27`)도 함께 올린다.
- Biome 2.6 은 Markdown·YAML·SVG 도 검사한다. Markdown 서식은 꺼 두었고 YAML 은 켜져 있다(`.github/*.yml` 을 고치면 `npm run lint`). `public/` SVG 는 `<title>` 이 있어야 한다. Biome 을 올릴 때마다 `npx biome migrate --write` 로 `$schema` 를 맞춘다(안 맞아도 lint 는 통과해 CI 가 잡지 않는다).
- TypeScript 7(#74): 전역 타입(`google.maps` 등)은 `tsconfig.json` `types` 에 적어야 들어온다. TS 7 에는 JS 컴파일러 API·`tsserver` 가 없어 Next 는 `tsc` CLI 로 검사한다 — `experimental.useTypeScriptCli` 를 false 로 두지 않는다. tsbuildinfo 는 `types` 에 항목을 **더하는** 변경을 무효화하지 않으니, 더하면 로컬 `tsconfig.tsbuildinfo` 를 지우고 Vercel 에서 옛 오류가 나면 캐시 없이 다시 배포한다.
