// 회원 접속기록(#164)을 쓸지 정하는 순수 판정. member-access.ts 가 쓰고 node --test 가 직접 import 한다.
import type { memberAccessStoreConfig } from "./member-access-store.ts";

// 탈퇴 기록(설계 §5.4): 남길 때가 아니거나(active = memberWithdrawalRecordActive: 표지 판 시행 중이거나 끝난 지
// 93일 안) 프로덕션이 아니면(null) 건너뛰고, 남길 때 프로덕션에 설정이 빠졌으면 탈퇴를 멈춘다(보관 의무를 지키지
// 못한 채 회원 행을 지우지 않는다).
export function withdrawalRecordPlan(
  active: boolean,
  config: ReturnType<typeof memberAccessStoreConfig>,
): "skip" | "write" | "fail" {
  if (!active || config === null) return "skip";
  if (config === "misconfigured") return "fail";
  return "write";
}

// 탈퇴 순서(설계 §5.4): 탈퇴 기록(record)이 끝난 뒤에만 회원 행을 지운다(remove). record 가 거부하면 remove 를
// 부르지 않고 그 거부를 그대로 돌려준다(부르는 쪽 deleteAccountAction 이 ACCOUNT_DELETE_FAILED 를 돌려줌).
export async function withdrawThenDelete<T>(steps: {
  record: () => Promise<void>;
  remove: () => Promise<T>;
}): Promise<T> {
  await steps.record();
  return steps.remove();
}
