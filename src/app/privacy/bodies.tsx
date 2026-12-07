import type { ReactNode } from "react";
import type { PrivacyEffective } from "@/lib/privacy-versions";
import { Policy20261212 } from "./policy-2026-12-12";

// 판마다 본문을 따로 둔다. 새 판을 낼 때 PRIVACY_VERSIONS 와 여기에 함께 더한다(빠지면 타입 오류).
export const PRIVACY_BODIES: Record<PrivacyEffective, () => ReactNode> = {
  "2026-12-12": Policy20261212,
};
