import type { Metadata } from "next";
import { PRIVACY_VERSIONS } from "@/lib/privacy-versions";
import { PRIVACY_BODIES } from "../bodies";
import { PrivacyDocument } from "../privacy-document";

// 판마다 정적 폴더를 둔다(동적 [date] 는 아무 주소나 런타임 생성을 일으킨다). 새 판은 이 폴더를 본떠 더한다.
export const ensureStatic = "navigation";

export const metadata: Metadata = { title: "개인정보 처리방침 · Trip Planner" };

const version = PRIVACY_VERSIONS.find((v) => v.effective === "2026-12-12");

export default function PrivacyVersionPage() {
  if (!version) throw new Error("privacy version 2026-12-12 missing");
  const Body = PRIVACY_BODIES["2026-12-12"];
  return (
    <PrivacyDocument version={version}>
      <Body />
    </PrivacyDocument>
  );
}
