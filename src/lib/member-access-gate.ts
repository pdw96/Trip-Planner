// 회원 접속기록(#164)을 쓸지 정하는 순수 판정. member-access.ts 가 쓰고 node --test 가 직접 import 한다.
import type { memberAccessStoreConfig } from "./member-access-store.ts";

// 탈퇴 기록(설계 §5.4): 시행 전이거나 프로덕션이 아니면(null) 건너뛰고, 시행 중 프로덕션에 설정이 빠졌으면
// 탈퇴를 멈춘다(보관 의무를 지키지 못한 채 회원 행을 지우지 않는다).
export function withdrawalRecordPlan(
  active: boolean,
  config: ReturnType<typeof memberAccessStoreConfig>,
): "skip" | "write" | "fail" {
  if (!active || config === null) return "skip";
  if (config === "misconfigured") return "fail";
  return "write";
}
