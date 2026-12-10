import Link from "next/link";
import { nameInitial } from "@/lib/name-initial";

// 휴대폰 홈 머리의 [내 정보](#241): 좁은 폭에서 앱 이름이 꺾이지 않게 글자 버튼 대신 이름 첫 글자 동그라미.
// 사람 모양 아이콘은 아래 [함께] 탭(두 사람)과 헷갈려 쓰지 않는다. 화면 읽기에는 "내 정보" 로 읽힌다.
export function AccountAvatarLink({ name }: { name: string }) {
  const initial = nameInitial(name);
  return (
    <Link
      href="/account"
      aria-label="내 정보"
      title="내 정보"
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-field-line bg-surface text-[15px] font-bold transition-colors hover:bg-field"
    >
      <span aria-hidden>{initial || "나"}</span>
    </Link>
  );
}
