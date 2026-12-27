---
paths:
  - "src/lib/budget*.ts"
  - "src/lib/fx*.ts"
  - "src/db/queries/budget.ts"
  - "src/app/trips/budget-actions.ts"
  - "src/app/trips/**/budget-*"
  - "src/app/trips/**/money-fields.tsx"
  - "src/app/trips/schedule-actions.ts"
  - "src/app/trips/**/schedule-item-form.tsx"
  - "src/db/queries/schedule-items.ts"
---

# 예산·지출(#14)

`docs/status.md` '알아 둘 것' 에서 옮겼다. 쿼리 권한(지출 행 보이기)은 `.claude/rules/queries.md`.

- 금액은 통화 최소 단위 정수(`bigint`, 10^12 미만), 환율은 `numeric(20,10)` "현지 1 = 예산 몇". 돈 계산은 `src/lib/budget.ts` 하나(환율 곱은 BigInt, 행마다 반올림). 통화 목록·자릿수·100 단위 표시(엔·동·루피아)도 거기. tsconfig 대상이 ES2017 이라 BigInt 글자(`10n`) 대신 `BigInt(10)`.
- 예상은 그 여행의 예정 환율, 실제는 행에 저장한 결제일 환율로 바꾼다. 환율 결정은 `decideRate` 하나. 받기 실패는 예정 환율(`planned`)로 저장하고 다시 저장할 때 다시 받는다. 환율은 `api.frankfurter.dev`(클라우드 환경 허용 호스트).
- 실제 지출은 완료와 상관없이 쓸 수 있다(미리 결제한 일정, #89 §5.6). 완료 체크는 실제를 지우지도 막지도 않는다(`setScheduleItemDoneAction`). 일정 고치기 양식은 완료와 무관하게 실제 칸을 그리고, 그 쪽 실제 칸은 양식이 보낸 표시(모임 `actualShown=1`, 내 돈 `mineActualShown=1`)가 있을 때만 읽는다. 표시가 없으면(칸이 없던 낡은 양식) 저장된 실제를 그대로 둔다. 지금 DB 상태(완료 여부·실제 유무)를 다시 보는 검사는 없다. 잔뼈에는 모임 돈이 없어 내 돈 쪽만 읽는다.
- 통화 바꾸기 규칙(설계 §5.2)은 `upsertTripBudget` 한 문 안에서 확인한다. 설정 저장과 금액 쓰기가 동시에 일어나는 경쟁은 막지 못한다(#120).
- 카드 양식은 저장 동작 안에서 닫는다(`budget-forms.tsx` 의 `closingOnSave`). 저장으로 카드 모양이 바뀌면 양식이 새 자리에서 다시 그려져 effect 로는 닫히지 않는다.
- 지도 첫 탭은 여행 중이면 "오늘"이다. 예산이 없으면 N일차 탭에는 카드가 없어 [전체] 를 눌러야 "예산 정하기" 가 보인다.
- 예산 설정·예산 항목 양식의 select 는 `defaultValue` 이고, 결과마다 감싼 칸의 `key`(`resultKey(state)`)를 바꿔 다시 만든다(#285, 이유는 `.claude/rules/ui.md` 'React·Next'). 제어 `value` 로 바꾸지 않는다.
