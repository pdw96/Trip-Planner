import Link from "next/link";
import { AppName } from "@/app/ui/app-name";
import { sectionTitleClass } from "@/app/ui/styles";
import {
  isPastVersion,
  PRIVACY_VERSIONS,
  previousPrivacyVersionsIn,
} from "@/lib/privacy-versions";

// "2026-12-12" → "2026년 12월 12일". 목록의 값만 들어오므로 형식 검사는 하지 않는다.
function formatDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

const linkClass = "underline underline-offset-4";

// 판 상관없이 같은 틀: 앱 이름, (지난 판이면) 안내 한 줄, 본문, 이전 판 목록.
export function PrivacyDocument({
  version,
  upcoming = null,
  today,
  children,
}: {
  // 한국 시간 날짜(kstDate). 지난 판 판단에 쓴다.
  today: string;
  // upcoming: 이 판이 아직 시행 전이다(시행 예정 판의 정적 페이지가 쓴다).
  version: { effective: string; until: string | null; upcoming?: boolean };
  // 지금 판 화면에서 안내할 시행 예정 판.
  upcoming?: { effective: string } | null;
  children: React.ReactNode;
}) {
  const previous = previousPrivacyVersionsIn(PRIVACY_VERSIONS, today);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Link href="/" className="w-fit">
        <AppName />
      </Link>
      {upcoming && (
        <p className="text-sm text-sub">
          {formatDate(upcoming.effective)}부터 바뀌는 처리방침이 있어요.{" "}
          <Link href={`/privacy/${upcoming.effective}`} className={linkClass}>
            바뀌는 판 보기
          </Link>
        </p>
      )}
      {version.upcoming && (
        <p className="text-sm text-sub">
          이 판은 {formatDate(version.effective)}부터 적용됩니다.{" "}
          <Link href="/privacy" className={linkClass}>
            지금 판 보기
          </Link>
        </p>
      )}
      {version.until !== null && isPastVersion(version, today) && (
        <p className="text-sm text-sub">
          이 판은 {formatDate(version.effective)}부터{" "}
          {formatDate(version.until)}
          까지 적용됐습니다.{" "}
          <Link href="/privacy" className={linkClass}>
            지금 판 보기
          </Link>
        </p>
      )}
      {children}
      {previous.length > 0 && (
        <section className="flex flex-col gap-3 border-t border-rule pt-6">
          <h2 className={sectionTitleClass}>이전 판</h2>
          <ul className="flex flex-col gap-1.5 text-sm">
            {previous.map((v) => (
              <li key={v.effective}>
                <Link href={`/privacy/${v.effective}`} className={linkClass}>
                  {formatDate(v.effective)}부터 적용
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
