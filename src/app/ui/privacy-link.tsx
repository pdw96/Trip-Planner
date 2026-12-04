import Link from "next/link";
import { privacyLinkClass } from "@/app/ui/styles";

export function PrivacyLink() {
  return (
    <Link href="/privacy" className={privacyLinkClass}>
      개인정보 처리방침
    </Link>
  );
}
