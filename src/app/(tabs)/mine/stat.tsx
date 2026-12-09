// 내 여행 탭·다녀온 곳 화면의 수 칸(#122, #126). <dl> 안에 둔다.
export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-surface p-3">
      <dt className="text-xs text-sub">{label}</dt>
      <dd className="text-xl font-bold">{value}</dd>
    </div>
  );
}
