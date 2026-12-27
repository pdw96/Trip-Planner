---
paths:
  - "src/app/**/*.tsx"
  - "src/app/globals.css"
  - "src/app/ui/**"
  - "src/lib/day-line.ts"
  - "src/lib/sheet-drag.ts"
  - "src/app/**/sheet-dialog.ts"
---

# 화면 코드

`docs/status.md` '알아 둘 것' 에서 옮겼다. 브라우저로 확인하는 방법은 `browser-check` 스킬.

## 디자인 토큰(#53)

- 색은 `src/app/globals.css` 의 CSS 변수 + `@theme inline` 하나. 다크 모드는 변수만 바꾼다. 컴포넌트에 `dark:` 클래스·`zinc-*`·`black/[.08]` 같은 값을 쓰지 않는다.
- 공용 클래스는 `src/app/ui/styles.ts`(`buttonClass`, `fieldClass` 는 **폭 없음** — 쓰는 쪽이 `w-full` 등을 붙인다, `cardClass` 등).
- 날짜 색은 `src/lib/day-line.ts` 의 `lineClass(dayNumber, "bg"|"text"|"border")`. Tailwind 가 찾도록 클래스 이름을 표로 적어 두었다(문자열 조립 금지). 노선 색은 `section` 의 `style={{"--line": lineVar(n)}}` 를 자식이 `bg-(--line)` 으로 읽는다. **`lineVar` 는 `:root` 의 `--line-N`** 을 가리킨다(`@theme inline` 은 `--color-*` 를 CSS 변수로 내보내지 않아 `var(--color-line-N)` 은 비어 있다). 지도 선 hex(`LINE_HEX`)가 `globals.css` 와 어긋나면 `day-line.test.mjs` 가 실패한다. 노선 색은 글자에 쓰지 않는다(주황·노랑 대비 4.5:1 미만).
- 여행 기간 상한은 365일(`TRIP_MAX_DAYS`, `src/lib/trip-input.ts`)이다. 날을 펼치는 `tripDays` 는 여전히 목록에서 쓰지 않는다(`tripCountdown`·`tripDayCount`). 긴 여행(15일 이상) 여행 화면은 `useSelectedDay().week` 로 7일 묶음만 보인다(#119).
- 전역 `:focus-visible` 외곽선은 레이어 밖 CSS 라 Tailwind `outline-none` 이 이기지 못한다.

## 여행 화면

- 고른 날은 `selected-day.tsx` 하나(`useSelectedDay()`). `onBeforeSelect` 는 고른 날이 **바뀌기 직전**에만 불린다 — 예산 칸이 이를 써서 제자리를 지킨다(#88). 고르지 않은 날·[전체] 전용 칸은 `ShownWhen`(`<div hidden>`)으로 그리되 감춘다.
- 아래 예산 줄(`budget-dock.tsx`)은 `budget-area.tsx` 가 fragment 로 그려 article 의 직계 자식(sticky bottom-0). 예산 칸이 보이면 transform·opacity + `inert` 로 숨는다. 시트 `<dialog>` 는 그 줄 **밖**에 둔다(줄이 inert 가 되면 안의 모달도 막힌다).
- 바텀 시트(#97): `touch-action` 은 가장 가까운 스크롤 영역까지만 조상과 합쳐진다. 그래서 시트 칩 줄에 직접 `touch-pan-x`(`DayChips panXOnly`). 위 날짜 줄에 주면 페이지 세로 스크롤이 막힌다. `<dialog>` 의 바깥 판정은 좌표로도 본다(`sheet-dialog.ts`).
- 그 자리 입력칸은 양식의 effect 가 아니라 저장 action 안에서(같은 전환), 아직 열려 있을 때만 닫는다. 저장하면 줄이 다른 자리로 옮겨 갈 수 있다(`schedule-editor.tsx`).

## React·Next

- `useOptimistic` 전환 안에서 `router.refresh()` 를 부르면 새로 고침이 끝날 때까지 낙관 값이 남는다. 되돌린 뒤 effect 에서 부른다(`schedule-day-items.tsx`).
- `items.map` 에서 `[이동 줄, 일정 줄]` 배열을 돌려주면 앞에 일정이 들어올 때 뒤 줄이 모두 다시 마운트된다. `<Fragment key={item.id}>` 로 묶는다.
- `useActionState` 양식은 action 이 끝난 뒤(검증 오류여도) React 가 `form.reset()` 한다. select 는 둘 다 고른 값을 잃는다(#285).
  - 비제어(`defaultValue`)는 **처음 그린** 값으로 돌아간다. 나중에 `defaultValue` 가 바뀌어도 그렇다. 돌려받은 값이나 결과로 `key` 를 걸어 다시 만든다(`place-fields.tsx`, `budget-forms.tsx` 의 `resultKey`).
  - 제어(`value`)는 첫 항목으로 돌아간다. `region-field.tsx` 처럼 `reset` 이벤트 뒤(microtask) 값을 되돌린다.
- Server Action 을 부르는 양식·단추는 요청이 결과 없이 끝날 때(연결 끊김, 서버 오류)를 `src/app/trips/action-failure.ts` 로 받는다: 양식은 `keepOnFailure`, 단추는 `failureText`. 받지 않으면 `error.tsx` 로 바뀌어 적던 내용이 사라진다(#337·#339). 여행 화면 양식의 실패 문구는 `FormAlert`(`form-alert.tsx`)로 저장 단추 바로 위에 둔다.
- 저장된 값을 채워 여는 고치기 양식은 `src/app/trips/form-base-fields.tsx` 로 열 때의 값도 함께 보내고, Server Action 은 손대지 않은 칸을 쓰지 않는다(`src/lib/form-base.ts`, #347). 새 고치기 양식이나 칸에서 빠뜨리면, 켜 둔 화면에서 저장할 때 다른 사람이 그 사이 고친 값이 알림 없이 지워진다.
- Next 16 Activity 는 지나온 화면을 `display:none` 으로 보관하고 state 를 가진 채 다시 보인다. "어디서 왔는지" 같은 이동 상태를 state 나 `history.state` 에 두지 않는다(새로 고침 때 덮어씀). 직전 주소는 `NavigationTracker`(`src/app/ui/navigation-tracker.tsx`).
- 탭 화면(#122): 홈 `/`·함께 `/together`·내 여행 `/mine` 은 route group `src/app/(tabs)/` 의 레이아웃만 탭 막대를 그린다. 레이아웃은 감싸는 요소 없이 돌려줘야 `sticky bottom-0` 이 body 기준으로 붙는다. 여행·멤버를 바꾸는 동작의 목록 무효화는 `revalidatePath("/", "layout")`. 홈은 칸을 쌓는 구조(`HomeScreen`)라 칸 하나로 더한다.
- 앱 안 브라우저 판별은 `src/lib/in-app-browser.ts`. 판별 문자열은 앱 업데이트로 바뀔 수 있다. 초대 링크는 `/invite#<토큰>`(`#` 뒤는 서버로 가지 않는다).
