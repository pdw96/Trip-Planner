import {
  unstable_isUnrecognizedActionError,
  unstable_rethrow,
} from "next/navigation";
import { submittedValues } from "@/lib/submitted-values";
import { APP_UPDATED, SAVE_FAILED } from "./messages";

// Server Action 이 결과 없이 거부될 때(연결이 끊김, 서버 오류) 화면을 오류 화면으로 바꾸지 않고 문구만 보인다(#337).
// 받지 않으면 React 가 가장 가까운 error.tsx 로 넘겨 적던 내용이 사라진다. 새로 부르는 곳도 이 둘 중 하나로 받는다.
// Next 의 experimental.useOffline(자동 재전송)은 쓰지 않는다: 서버가 저장한 뒤 응답만 끊겨도 다시 보내 두 번 들어갈 수 있다.

// 보일 문구. 찾을 수 없음·로그인으로 보내기(redirect)는 Next 가 처리하게 다시 던진다.
export function failureText(
  error: unknown,
  message: string = SAVE_FAILED,
): string {
  unstable_rethrow(error);
  // 화면을 연 뒤 새로 배포돼 서버가 이 Action 을 모른다. 다시 눌러도 되지 않는다.
  if (unstable_isUnrecognizedActionError(error)) return APP_UPDATED;
  return message;
}

// 양식 action 용. 적은 내용을 돌려받은 값처럼 그대로 두고 formError 로 알린다.
export function keepOnFailure<
  S extends { values: object; errors: object; formError: string | null },
>(
  action: (prev: S, formData: FormData) => Promise<S>,
  message: string = SAVE_FAILED,
): (prev: S, formData: FormData) => Promise<S> {
  return async (prev, formData) => {
    try {
      return await action(prev, formData);
    } catch (error) {
      return {
        ...prev,
        values: submittedValues(prev.values, formData),
        errors: {},
        formError: failureText(error, message),
      };
    }
  };
}
