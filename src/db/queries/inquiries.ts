// 앱 안 문의(#144). 회원 쿼리는 첫 인자로 userId 를 받아 그 사람의 문의만 다룬다.
// 운영자 쿼리(Operator 로 끝나는 것)는 userId 를 받지 않는다: 부르는 쪽(운영자 화면·액션)이 먼저 getOperator() 로
// 운영자인지 확인한다(CLAUDE.md 예외). 운영자에게는 문의·답, 보낸 사람 이름, 고른 여행의 이름만 보인다.
import "server-only";
import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { inquiries, trips, user } from "@/db/schema";
import { isUuid } from "@/lib/ids";
import { accessibleTrips } from "./trips";

export type MyInquiry = {
  id: string;
  body: string;
  answer: string | null;
  answeredAt: Date | null;
  createdAt: Date;
  // 고른 여행을 지금도 볼 수 있으면 그 이름. 여행이 지워졌거나 나간 여행이면 null.
  tripTitle: string | null;
};

export async function listMyInquiries(userId: string): Promise<MyInquiry[]> {
  return (
    db
      .select({
        id: inquiries.id,
        body: inquiries.body,
        answer: inquiries.answer,
        answeredAt: inquiries.answeredAt,
        createdAt: inquiries.createdAt,
        tripTitle: trips.title,
      })
      .from(inquiries)
      .leftJoin(
        trips,
        and(eq(trips.id, inquiries.tripId), accessibleTrips(userId)),
      )
      .where(eq(inquiries.userId, userId))
      // 상한을 두지 않는다: 화면에 페이지 이동이 없어 잘리면 오래된 문의를 보거나 지울 수 없다. 답을 기다리는 문의는
      // 5개까지라 한 사람의 문의가 화면을 무겁게 할 만큼 쌓일 일은 드물다(Codex, PR #257).
      .orderBy(desc(inquiries.createdAt))
  );
}

export async function countMyInquiries(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(inquiries)
    .where(eq(inquiries.userId, userId));
  return row?.n ?? 0;
}

export async function countMyOpenInquiries(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(inquiries)
    .where(and(eq(inquiries.userId, userId), isNull(inquiries.answeredAt)));
  return row?.n ?? 0;
}

// 고른 여행은 지금 볼 수 있는 여행이어야 한다. 아니면 쓰지 않고 false("찾을 수 없음"과 같게 다룬다).
export async function createInquiry(
  userId: string,
  input: { tripId: string | null; body: string },
): Promise<boolean> {
  if (input.tripId !== null) {
    if (!isUuid(input.tripId)) return false;
    const [trip] = await db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.id, input.tripId), accessibleTrips(userId)))
      .limit(1);
    if (!trip) return false;
  }
  await db
    .insert(inquiries)
    .values({ userId, tripId: input.tripId, body: input.body });
  return true;
}

// 내 문의 지우기(답을 받은 것도). 남의 것·없는 것은 false.
export async function deleteMyInquiry(
  userId: string,
  inquiryId: string,
): Promise<boolean> {
  if (!isUuid(inquiryId)) return false;
  const deleted = await db
    .delete(inquiries)
    .where(and(eq(inquiries.id, inquiryId), eq(inquiries.userId, userId)))
    .returning({ id: inquiries.id });
  return deleted.length > 0;
}

export type OperatorInquiry = {
  id: string;
  body: string;
  answer: string | null;
  answeredAt: Date | null;
  createdAt: Date;
  askerName: string;
  tripTitle: string | null;
};

// 운영자 화면: 답을 기다리는 것(오래된 순) 전부와 최근에 답한 것 30개.
export async function listInquiriesForOperator(): Promise<{
  open: OperatorInquiry[];
  answered: OperatorInquiry[];
}> {
  const columns = {
    id: inquiries.id,
    body: inquiries.body,
    answer: inquiries.answer,
    answeredAt: inquiries.answeredAt,
    createdAt: inquiries.createdAt,
    askerName: user.name,
    tripTitle: trips.title,
  };
  const base = () =>
    db
      .select(columns)
      .from(inquiries)
      .innerJoin(user, eq(user.id, inquiries.userId))
      // 회원 화면(listMyInquiries)과 같게, 보낸 사람이 지금도 볼 수 있는 여행일 때만 이름을 보인다.
      .leftJoin(
        trips,
        and(
          eq(trips.id, inquiries.tripId),
          sql`(${trips.userId} = ${inquiries.userId} OR EXISTS (SELECT 1 FROM trip_members m WHERE m.trip_id = ${trips.id} AND m.user_id = ${inquiries.userId}))`,
        ),
      );
  const [open, answered] = await Promise.all([
    base()
      .where(isNull(inquiries.answeredAt))
      .orderBy(asc(inquiries.createdAt))
      .limit(200),
    base()
      .where(isNotNull(inquiries.answeredAt))
      .orderBy(desc(inquiries.answeredAt))
      .limit(30),
  ]);
  return { open, answered };
}

export async function countOpenInquiriesForOperator(): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(inquiries)
    .where(isNull(inquiries.answeredAt));
  return row?.n ?? 0;
}

// 답은 한 번만 쓴다. 이미 답했거나 없거나(회원이 그 사이 지움) id 가 틀리면 false.
export async function answerInquiryAsOperator(
  inquiryId: string,
  answer: string,
): Promise<boolean> {
  if (!isUuid(inquiryId)) return false;
  const updated = await db
    .update(inquiries)
    .set({ answer, answeredAt: sql`now()` })
    .where(and(eq(inquiries.id, inquiryId), isNull(inquiries.answeredAt)))
    .returning({ id: inquiries.id });
  return updated.length > 0;
}
