---
paths:
  - "src/lib/log-scrub.ts"
  - "src/instrumentation.ts"
---

# 로그 거르개(#149)

`docs/status.md` '알아 둘 것' 에서 옮겼다. 무엇을 남기는지는 코드와 `log-scrub.test.mjs` 가 정한다. 고칠 때 놓치기 쉬운 것만 적는다.

- DB 드라이버 오류의 cause 메시지에는 값(회원 데이터)이 들어 있다. 그래서 메시지는 지우고 `code`·`constraint`·`table`·`column` 같은 이름 칸만 남긴다. 이름 칸을 더 통과시키기 전에 값이 들어갈 수 있는지 본다.
- Drizzle 0.45 오류의 `name` 은 `DrizzleQueryError` 가 아니라 `Error` 다. 이름으로 오류 종류를 가르지 않는다.
- 스택 위치는 원본 줄이 아니라 빌드된 묶음 파일(`.next/server/chunks/…`) 기준이다.
- 미리 그리기(prerender) 중에는 `register()` 가 돌지 않아 빌드 로그는 거르지 않는다. `next dev` 는 Server Function 인자를 로그에 찍는다(개발 서버만).
