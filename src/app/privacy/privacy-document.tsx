import Link from "next/link";
import { AppName } from "@/app/ui/app-name";
import { sectionTitleClass } from "@/app/ui/styles";
import { PRIVACY_VERSIONS } from "@/lib/privacy-versions";

// "2026-12-12" → "2026년 12월 12일". 목록의 값만 들어오므로 형식 검사는 하지 않는다.
function formatDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

const linkClass = "underline underline-offset-4";

// 판 상관없이 같은 틀: 앱 이름, (지난 판이면) 안내 한 줄, 본문, 이전 판 목록.
export function PrivacyDocument({
  version,
  children,
}: {
  version: { effective: string; until: string | null };
  children: React.ReactNode;
}) {
  const previous = PRIVACY_VERSIONS.filter((v) => v.until !== null);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <Link href="/" className="w-fit">
        <AppName />
      </Link>
      {version.until !== null && (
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
