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
- 새 판은 `src/app/privacy/policy-<시행일>.tsx` 파일을 하나 더하고 `src/app/privacy/bodies.tsx` 에 등록한 뒤, `src/lib/privacy-versions.ts` 맨 앞에 넣고 앞 판의 `until` 을 새 시행일로 채운다. 판마다 정적 폴더 `src/app/privacy/<시행일>/page.tsx` 도 하나 더 만든다(`2026-12-12/page.tsx` 를 본뜬다. 동적 `[date]` 경로는 쓰지 않는다). 옛 판 파일은 고치지 않는다(오타도 마찬가지). 예외: 공개했지만 아직 시행 전인 판은 시행 전에 그 파일을 고쳐 사실을 바로잡을 수 있다(사용자 결정, #195·#211). 파일 머리 주석에 고친 PR 을 적는다.
- 처리 항목·목적처럼 권리에 중대한 변경은 바뀌기 전후를 비교하는 표로 따로 알린다(작성지침 84쪽). 불리하지 않은 변경은 시행일 = 배포일(#194). **불리한 변경**은 시행일 = 배포일 + 7일 이상으로 잡고, `/privacy` 의 시행 예정 안내와 탭 화면 공지 한 줄로 알린다(#164).
- `PRIVACY_VERSIONS` 항목의 `memberAccessLog` 같은 표지를 바꾸는 판의 PR 이 그 수집을 켜고 끈다. 표지를 단 판이 시행되는 동안만 접속을 기록하므로 뒤 판이 표지를 빼면 접속 기록이 멈춘다. 탈퇴 기록(탈퇴 회원의 이메일)은 남은 접속 파일의 주인을 알 수 있게 표지 판이 끝난 뒤에도 93일 더 남긴다(`memberWithdrawalRecordActive`). 그래서 표지를 빼는 판의 본문에도 그 93일 동안 탈퇴 회원 이메일을 보관한다고 적는다.
