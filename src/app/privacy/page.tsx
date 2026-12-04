import type { Metadata } from "next";
import { currentPrivacyVersion } from "@/lib/privacy-versions";
import { PRIVACY_BODIES } from "./bodies";
import { PrivacyDocument } from "./privacy-document";

// 세션·쿠키·DB 를 읽지 않는다. 로그인 여부와 상관없이 같은 정적 화면이어야 한다.
export const ensureStatic = "navigation";

export const metadata: Metadata = { title: "개인정보 처리방침 · Trip Planner" };

export default function PrivacyPage() {
  const version = currentPrivacyVersion();
  const Body = PRIVACY_BODIES[version.effective];
  return (
    <PrivacyDocument version={version}>
      <Body />
    </PrivacyDocument>
  );
}
