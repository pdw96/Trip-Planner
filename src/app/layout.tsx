import { connection } from "next/server";
import "@fontsource/ibm-plex-sans-kr/400.css";
import "@fontsource/ibm-plex-sans-kr/500.css";
import "@fontsource/ibm-plex-sans-kr/600.css";
import "@fontsource/ibm-plex-sans-kr/700.css";
import type { Metadata } from "next";
import { Suspense } from "react";
import { NavigationTracker } from "@/app/ui/navigation-tracker";
import { StagingBadge } from "@/app/ui/staging-badge";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trip Planner",
  description: "여행 계획을 만들고 관리합니다.",
};

async function DynamicLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="ko" className="h-full font-sans antialiased">
      <body className="min-h-full flex flex-col">
        <StagingBadge />
        {children}
        {/* 여행 화면 "← 뒤로"가 쓰는 직전 주소(#122). 그리는 것은 없다. */}
        <Suspense fallback={null}>
          <NavigationTracker />
        </Suspense>
      </body>
    </html>
  );
}
export default function RootLayout(props: LayoutProps<"/">) {
  return (
    <Suspense fallback={null}>
      <DynamicLayout {...props} />
    </Suspense>
  );
}
