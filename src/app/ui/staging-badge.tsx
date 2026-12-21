import { isStaging } from "@/lib/staging";

// 시험 서버(#292) 표지. 시험 서버에서만 화면 맨 위에 작은 띠를 그리고, 그 밖에서는 아무것도 그리지 않는다.
// 커밋 앞 7자로 지금 시험 서버에 올라간 dev 커밋을 알 수 있다.
export function StagingBadge() {
  if (!isStaging(process.env)) return null;
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7);
  return (
    <div className="bg-warn-surface px-4 py-1 text-center text-xs font-semibold text-warn">
      {sha ? `시험 서버 · dev ${sha}` : "시험 서버"}
    </div>
  );
}
