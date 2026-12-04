import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { findPrivacyVersion, PRIVACY_VERSIONS } from "@/lib/privacy-versions";
import { PRIVACY_BODIES } from "../bodies";
import { PrivacyDocument } from "../privacy-document";

export const ensureStatic = "navigation";

export const metadata: Metadata = { title: "개인정보 처리방침 · Trip Planner" };

// cacheComponents 에서는 dynamicParams 를 못 쓰므로 목록의 판만 미리 만들고, 그 밖의 값은 notFound().
export function generateStaticParams() {
  return PRIVACY_VERSIONS.map((v) => ({ date: v.effective }));
}

export default async function PrivacyVersionPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  const version = findPrivacyVersion(date);
  if (!version) notFound();
  const Body = PRIVACY_BODIES[version.effective];
  return (
    <PrivacyDocument version={version}>
      <Body />
    </PrivacyDocument>
  );
}
