"use client";
import { sectionTitleClass } from "@/app/ui/styles";
import { lineClass, lineVar } from "@/lib/day-line";
import { dateLabel } from "@/lib/schedule";
import { ScheduleDayItems } from "./schedule-day-items";
import {
  AddScheduleItem,
  MovedNotice,
  ScheduleEditorProvider,
} from "./schedule-editor";
import type { scheduleModel } from "./schedule-model";
import { ShownWhen } from "./selected-day";
import { WeekFooter } from "./week-footer";

// 날마다 노선 색을 CSS 변수로 물려준다(레일·역·일정 추가 동그라미가 bg-(--line) 으로 읽는다, #53 설계 §5.6).
function lineStyle(dayNumber: number | null): React.CSSProperties {
  return { "--line": lineVar(dayNumber) } as React.CSSProperties;
}

export function ScheduleView({
  placeOptions,
  companions,
  naverRule,
  record,
  canEdit,
  tripId,
  today,
  dayOptions,
  budget,
  days,
  outside,
}: Awaited<ReturnType<typeof scheduleModel>>) {
  return (
    <section aria-labelledby="schedule-heading" className="flex flex-col gap-6">
      <h2 id="schedule-heading" className={sectionTitleClass}>
        일정
      </h2>
      <ScheduleEditorProvider
        places={placeOptions}
        companions={companions}
        naverMap={naverRule}
        record={record}
        spineReadOnly={!canEdit}
        budget={budget}
      >
        {days.map(({ day, items: dayItems, travel }) => (
          <ShownWhen key={day.date} value={day.date}>
            <section
              id={`day-${day.date}`}
              aria-labelledby={`day-${day.date}-heading`}
              style={lineStyle(day.dayNumber)}
              className="flex scroll-mt-28 flex-col gap-2"
            >
              <h3
                id={`day-${day.date}-heading`}
                tabIndex={-1}
                className="flex items-center gap-2 text-[17px] font-bold"
              >
                <span
                  aria-hidden
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-on-line tabular-nums ${lineClass(day.dayNumber, "bg")}`}
                >
                  {day.dayNumber}
                </span>
                <span className="sr-only">{day.dayNumber}일차 </span>
                {dateLabel(day.date, false)}
                {day.date === today && (
                  <span className="rounded-full bg-foreground px-2 py-0.5 text-xs font-semibold text-on-ink">
                    오늘
                  </span>
                )}
              </h3>
              <ScheduleDayItems
                tripId={tripId}
                date={day.date}
                items={dayItems}
                dateOptions={dayOptions}
                travel={travel}
              />
              <AddScheduleItem tripId={tripId} date={day.date} />
            </section>
          </ShownWhen>
        ))}
        <WeekFooter />
        <MovedNotice from={null} />
        {outside.length > 0 && (
          <ShownWhen value="all">
            <section
              aria-labelledby="schedule-outside-heading"
              style={lineStyle(null)}
              className="flex flex-col gap-3"
            >
              <div className="flex flex-col gap-1">
                <h3
                  id="schedule-outside-heading"
                  className="text-[17px] font-bold"
                >
                  여행 기간 밖 일정
                </h3>
                <p className="text-sm text-sub">
                  {!canEdit
                    ? "여행 날짜를 바꿔 기간 밖에 남은 일정이에요. 내 일정만 눌러서 날짜를 옮기거나 지울 수 있어요."
                    : "여행 날짜를 바꿔 기간 밖에 남은 일정이에요. 눌러서 날짜를 옮기거나 지울 수 있어요."}
                </p>
              </div>
              {outside.map((group) => (
                <div key={group.date} className="flex flex-col">
                  <h4 className="text-sm font-semibold text-sub">
                    {group.label}
                  </h4>
                  <ScheduleDayItems
                    tripId={tripId}
                    date={group.date}
                    items={group.items}
                    dateOptions={[
                      {
                        value: group.date,
                        label: dateLabel(group.date, true),
                        dayNumber: null,
                      },
                      ...dayOptions,
                    ]}
                    travel={null}
                  />
                </div>
              ))}
            </section>
          </ShownWhen>
        )}
      </ScheduleEditorProvider>
    </section>
  );
}
