// 개인정보 처리방침의 접속 기록(#164): 회원이 접속하면(getCurrentUser) 응답 뒤에 접속 파일을, 탈퇴하면 회원 행을 지우기
// 전에 탈퇴 파일을 버킷에 쓴다. 시행일 전(memberAccessLogActive)이거나 프로덕션이 아니면 아무것도 하지 않는다(설계 §5.2·§5.4).
// 탈퇴 기록만은 표지 판이 끝난 뒤에도 93일 더 쓴다(memberWithdrawalRecordActive, 남은 접속 파일의 주인을 알 수 있게).
// 회원 번호·IP·이메일·파일 이름을 로그에 남기지 않는다. 실패는 고정 문구 LoggableError 로만.
import { logServerError } from "@/lib/server-error";
import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { LoggableError } from "@/lib/log-scrub";
import { withdrawalRecordPlan } from "@/lib/member-access-gate";
import {
  AccessDedupe,
  accessRecordBody,
  recordObjectName,
  withdrawnRecordBody,
} from "@/lib/member-access-record";
import {
  memberAccessStoreConfig,
  putRecord,
  warmUploadAuth,
} from "@/lib/member-access-store";
import {
  memberAccessLogActive,
  memberWithdrawalRecordActive,
} from "@/lib/privacy-versions";

// 서버 인스턴스마다 (회원, IP) 의 마지막 기록 시각(10분 묶음, 설계 §5.2).
const dedupe = new AccessDedupe();

function accessFailed(): void {
  logServerError(new LoggableError("[member-access] 접속 기록 실패"));
}

// 접속 기록을 응답 뒤로 미룬다. 화면에는 영향을 주지 않는다(실패해도 던지지 않음).
// IP 는 부르는 쪽이 요청 중에 읽어 넘긴다: Server Component 에서는 after 안에서 headers() 를 부를 수 없다
// (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md 'With request APIs').
export function scheduleAccessRecord(
  userId: string,
  ip: string | null,
  now: Date,
): void {
  if (!memberAccessLogActive(now)) return;
  const config = memberAccessStoreConfig(process.env);
  if (config === null) return;
  if (ip === null) {
    // 시행 중 프로덕션인데 요청 머리글에서 IP 를 못 얻음: 기록을 못 남기고 있음을 알린다. IP 자리에 빈 문자열
    // (IP 와 겹치지 않음)로 묶어 회원당 10분에 한 번만 찍고, 설정 빠짐처럼 claim 을 풀지 않는다.
    if (dedupe.claim(userId, "", now.getTime())) {
      logServerError(new LoggableError("[member-access] 접속 기록 IP 없음"));
    }
    return;
  }
  if (!dedupe.claim(userId, ip, now.getTime())) return;
  if (config === "misconfigured") {
    // 시행 중 프로덕션에 설정이 빠짐: 기록을 못 남기고 있음을 알린다(묶음 덕에 (회원, IP)당 10분에 한 번).
    // claim 을 일부러 풀지 않는다: 풀면 요청마다 이 로그가 찍힌다(설정이 고쳐질 때까지 되풀이).
    logServerError(new LoggableError("[member-access] 접속 기록 설정 없음"));
    return;
  }
  try {
    // GCP 접근 토큰은 요청 중에 받기 시작한다(이유는 warmUploadAuth 주석). 이 Promise 는 거부하지 않는다.
    const ready = warmUploadAuth(config);
    after(() =>
      putRecord(
        config,
        recordObjectName("access", now, randomUUID()),
        accessRecordBody(userId, ip, now),
        { waitFor: ready }, // ready 를 기다리는 시간도 putRecord 의 30초 상한 안에 든다
      ).catch(() => {
        dedupe.release(userId, ip);
        accessFailed();
      }),
    );
  } catch {
    // after 를 걸 수 없는 문맥이면 화면을 깨지 않고 다음 접속에서 다시 쓰게 둔다.
    dedupe.release(userId, ip);
    accessFailed();
  }
}

// 탈퇴 기록. 회원 행을 지우기 전에 기다린다. 써야 하는데 못 쓰면 던진다(부르는 쪽이 탈퇴를 멈춤).
export async function recordWithdrawal(
  userId: string,
  email: string,
  now: Date,
): Promise<void> {
  const config = memberAccessStoreConfig(process.env);
  // 접속 기록이 멈춘 뒤에도 남은 접속 파일(93일)이 있는 동안은 탈퇴 기록을 남긴다(memberWithdrawalRecordActive).
  const plan = withdrawalRecordPlan(memberWithdrawalRecordActive(now), config);
  if (plan === "skip") return;
  // 부르는 쪽(deleteAccountAction)은 오류를 삼키고 화면 문구만 돌려주므로 여기서 고정 문구로 알린다.
  // 설정 빠짐(운영자가 고칠 것)과 쓰기 실패(GCS·토큰 교환 쪽)를 다른 문구로 남긴다.
  if (plan === "fail" || config === null || config === "misconfigured") {
    const error = new LoggableError("[member-access] 탈퇴 기록 설정 없음");
    logServerError(error);
    throw error;
  }
  try {
    await putRecord(
      config,
      recordObjectName("withdrawn", now, randomUUID()),
      withdrawnRecordBody(userId, email, now),
    );
  } catch (error) {
    logServerError(new LoggableError("[member-access] 탈퇴 기록 실패"));
    throw error;
  }
}
