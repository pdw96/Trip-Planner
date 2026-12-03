---
paths:
  - "drizzle/**"
  - "src/db/schema.ts"
  - "drizzle.config.ts"
  - "scripts/migrate.mjs"
  - "scripts/db-reset-dev.mjs"
  - "src/lib/db-target.ts"
  - "src/lib/db-connect.ts"
---

# 마이그레이션 PR

마이그레이션을 만들거나 고칠 때만 필요한 절차라 `CLAUDE.md` 에서 옮겼다(2026-12-03 회고, 공식 권고: 특정 파일에만 필요한 규칙은 경로 규칙으로). 위 경로의 파일을 읽거나 고치면 Claude Code 가 이 파일을 불러온다.

프로덕션 적용은 머지 뒤 Vercel 프로덕션 빌드(`vercel-build` → `scripts/migrate.mjs --deploy`)가 한다. 머지 = 적용이다.

- 순서: PR 전에 세션이 로컬 개발 DB 에 `npm run db:migrate` 로 적용해 본다 → 사람이 SQL 을 보고 `human-approved` → Codex 결과를 본 뒤 자동 머지(squash) → 프로덕션 빌드가 잠금을 걸고 적용 → 세션이 빌드 로그(Vercel MCP `list_deployment_events`)에서 `migrate: 대상 프로덕션`·`migrate: 적용 <이름>` 과 READY·런타임 오류를 확인해 PR 댓글로 남긴다.
- PR 본문에 SQL 전문과 파괴적 여부 판정을 적는다.
- 마지막 적용보다 날짜가 이른데 적용되지 않은 마이그레이션이 있으면(두 마이그레이션 PR 이 만든 순서와 다르게 머지됨) 빌드가 멈춘다. 늦게 머지한 PR 의 마이그레이션을 지우고 `npm run db:generate` 로 다시 만든다. 그래서 마이그레이션 PR 은 하나씩 머지한다.
- 빌드가 실패하면 옛 배포가 그대로 돈다. 마이그레이션은 적용됐는데 `next build` 가 실패하면 고칠 때까지 옛 코드 + 새 DB 다. 트랜잭션 안에서 실패한 마이그레이션은 되돌려진다.
- 배포는 순간에 바뀌지 않아 옛 코드가 새 DB 에서 도는 때가 두 번 있다. PR 본문 "옛 코드와 새 DB" 에 둘 다 판정한다(안전 / 깨짐: 무엇이 얼마나 / 보안·데이터 손상).
  1. 적용부터 새 배포 READY 까지. 보통 몇 분이지만 `next build` 가 실패하면 고친 배포가 나갈 때까지다. 비어도 되는 칸·새 테이블은 대개 안전하고, 기본값 없는 NOT NULL 칸이나 색인·제약 교체는 옛 쿼리를 깰 수 있다(#89 `ON CONFLICT`).
  2. 그 뒤 옛 배포로 되돌릴 때(Instant Rollback). 새 모양 데이터가 쌓인 뒤라 칸 추가도 위험하다. 옛 코드가 새 칸을 모르고 지나치면 그 칸이 막던 것이 풀린다(#89 `owner_user_id`).
- 1이 깨지면 받아들일 위험을 적는다. 보안·데이터 손상이면 받아들이지 않고 PR 을 나눈다. 추가와 삭제가 섞이면 늘 나눈다(추가는 DB 먼저, 삭제는 코드 먼저).
- 칸·테이블 삭제는 PR 두 개: 1) 코드에서 안 쓰게 하고 `schema.ts` 에는 남긴다(기본값 없는 NOT NULL 칸이면 NOT NULL 을 푸는 마이그레이션을 함께) → READY → 2) `schema.ts` 에서 지워 삭제 마이그레이션. Drizzle 은 쿼리에 스키마의 칸 이름을 적어 1의 코드는 칸이 남은 DB 에서도 돈다.
- 2가 보안·데이터 손상이면 그 배포보다 이전 배포로는 되돌리지 않고, 고친 코드를 새로 배포한다. `docs/status.md` '알아 둘 것' 의 "롤백 금지선" 에 적는다. 마이그레이션 PR 의 머지 커밋은 revert 하지 않는다(코드가 되돌아가는 것은 롤백과 같고, 마이그레이션 파일·journal 만 사라져 DB 와 어긋난다). 되돌릴 것은 새 마이그레이션으로 한다.
