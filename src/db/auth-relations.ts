import { relations } from "drizzle-orm";
import { account, session, user } from "./schema";

// Better Auth의 세션 조회와 OAuth 계정 연결에서 쓰는 기존 외래 키다.
export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, { fields: [session.userId], references: [user.id] }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, { fields: [account.userId], references: [user.id] }),
}));

export const userRelations = relations(user, ({ many }) => ({
  accounts: many(account),
  sessions: many(session),
}));
