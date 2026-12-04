---
paths:
  - "src/db/schema.ts"
  - "src/lib/auth.ts"
  - "src/lib/google-maps-server.ts"
  - "src/lib/log-scrub.ts"
  - "src/app/privacy/**"
  - "src/lib/privacy-versions.ts"
  - "infra/**"
---

# 처리방침 개정(#142)

설계 §8 에서 옮겼다. 처리방침과 실제가 어긋나면 같은 PR 이나 바로 뒤 PR 로 개정한다.

- 새 칸·새 외부 서비스·쿠키·로그 보관 기간·수탁자·국외 이전을 바꾸면 처리방침 새 판을 같은 PR 이나 바로 뒤 PR 로 낸다.
- 새 판은 `src/app/privacy/policy-<시행일>.tsx` 파일을 하나 더하고 `src/app/privacy/bodies.tsx` 에 등록한 뒤, `src/lib/privacy-versions.ts` 맨 앞에 넣고 앞 판의 `until` 을 새 시행일로 채운다. 판마다 정적 폴더 `src/app/privacy/<시행일>/page.tsx` 도 하나 더 만든다(`2026-12-12/page.tsx` 를 본뜬다. 동적 `[date]` 경로는 쓰지 않는다). 옛 판 파일은 고치지 않는다(오타도 마찬가지).
- 처리 항목·목적처럼 권리에 중대한 변경은 바뀌기 전후를 비교하는 표로 따로 알린다(작성지침 84쪽). 안내 방법은 첫 개정 때 정한다.
