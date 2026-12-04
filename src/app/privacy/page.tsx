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

// 시행일(한국 시간 0시)이 지나면 판이 바뀌므로 짧은 시간 기반 캐시. 재검증(revalidate 5분)은 요청이 와야 뒤에서 돈다
// (stale-while-revalidate): 0시 뒤, 그 화면을 만든 지 5분이 지나 들어온 첫 요청은 옛 화면을 받고 다시 그리기를 일으키며,
// 다음 요청부터 새 판이다. 요청이 없어 1시간(expire)이 지나면 다음 요청은 새로 그린 화면을 기다린다. 이미 연 브라우저는
// 라우터 캐시(stale)로 5분 더 옛 화면을 쓸 수 있다. expire 를 5분 아래로 내리면 prerender 에서 빠져 정적 화면이 아니게 된다
// (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/cacheLife.md 'Prerendering behavior').
async function CurrentPrivacy() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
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
