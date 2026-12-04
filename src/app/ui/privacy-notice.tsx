import Link from "next/link";
import { upcomingPrivacyVersion } from "@/lib/privacy-versions";
import { getCurrentUser } from "@/lib/session";

// 새 처리방침 판이 예정 판으로 목록(PRIVACY_VERSIONS)에 오른 날부터 로그인한 회원에게 탭 화면 위에 보이는 한 줄(#164).
// 예정 판이 없으면 아무것도 그리지 않는다. 닫기 버튼은 없다(시행일이 지나면 저절로 사라진다).
// getCurrentUser() 가 connection() 을 먼저 기다리므로 그 뒤에는 new Date() 를 쓸 수 있다.
export async function PrivacyNotice() {
  const user = await getCurrentUser();
  if (!user) return null;
  const upcoming = upcomingPrivacyVersion(new Date());
  if (!upcoming) return null;
  return <PrivacyNoticeLine effective={upcoming.effective} />;
}

export function PrivacyNoticeLine({ effective }: { effective: string }) {
  // "2027-01-10" → "1월 10일"(앞의 0 없이).
  const [, month, day] = effective.split("-").map(Number);
  return (
    <p className="border-b border-rule bg-surface px-6 py-2 text-center text-sm">
      개인정보 처리방침이 {month}월 {day}일부터 바뀌어요.{" "}
      <Link
        href={`/privacy/${effective}`}
        className="whitespace-nowrap font-bold underline underline-offset-4"
      >
        바뀌는 내용 보기
      </Link>
    </p>
  );
}
