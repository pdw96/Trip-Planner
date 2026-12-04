import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import {
  kstDate,
  privacyVersionAt,
  upcomingPrivacyVersion,
} from "@/lib/privacy-versions";
import { PRIVACY_BODIES } from "./bodies";
import { PrivacyDocument } from "./privacy-document";

// 세션·쿠키·DB 를 읽지 않는다. 로그인 여부와 상관없이 같은 정적 화면이어야 한다.
export const ensureStatic = "navigation";

export const metadata: Metadata = { title: "개인정보 처리방침 · Trip Planner" };

// 시행일이 지나면 판이 바뀌므로 시간 기반 캐시(1시간 안에 새 판으로 넘어간다).
async function CurrentPrivacy() {
  "use cache";
  cacheLife("hours");
  const now = new Date();
  const version = privacyVersionAt(now);
  const upcoming = upcomingPrivacyVersion(now);
  const Body = PRIVACY_BODIES[version.effective];
  return (
    <PrivacyDocument version={version} upcoming={upcoming} today={kstDate(now)}>
      <Body />
    </PrivacyDocument>
  );
}

export default function PrivacyPage() {
  return <CurrentPrivacy />;
}
