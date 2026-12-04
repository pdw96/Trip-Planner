import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import {
  isUpcomingPrivacyVersion,
  kstDate,
  PRIVACY_VERSIONS,
} from "@/lib/privacy-versions";
import { PRIVACY_BODIES } from "../bodies";
import { PrivacyDocument } from "../privacy-document";

// 판마다 정적 폴더를 둔다(동적 [date] 는 아무 주소나 런타임 생성을 일으킨다). 새 판은 이 폴더를 본떠 더한다.
export const ensureStatic = "navigation";

export const metadata: Metadata = { title: "개인정보 처리방침 · Trip Planner" };

const version = PRIVACY_VERSIONS.find((v) => v.effective === "2026-12-12");

// 시행일이 지나면 "지난 판"·"시행 예정" 표시가 바뀌므로 /privacy 와 같은 짧은 시간 기반 캐시(넘어가는 시점은 /privacy 주석).
async function PrivacyVersion() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  if (!version) throw new Error("privacy version 2026-12-12 missing");
  const now = new Date();
  const Body = PRIVACY_BODIES["2026-12-12"];
  return (
    <PrivacyDocument
      version={{
        effective: version.effective,
        until: version.until,
        upcoming: isUpcomingPrivacyVersion(version.effective, now),
      }}
      today={kstDate(now)}
    >
      <Body />
    </PrivacyDocument>
  );
}

export default function PrivacyVersionPage() {
  return <PrivacyVersion />;
}
