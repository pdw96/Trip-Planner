---
paths:
  - "infra/**"
---

# infra 설정 PR

- `infra/staging/`·`infra/vercel/` 의 설정을 고친 PR 은 본문에 plan 예상(자원 주소와 바뀌는 칸)을 적는다. 머지 뒤 Actions `terraform` 이 사용자 승인 두 번을 받아 적용한다(#300, `infra/README.md` 'Actions 로 적용하기'). 세션은 승인할 때와 볼 것을 알리고, 요약이 예상과 같은지 읽어 알려 준다.
