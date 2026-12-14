import type { ReactNode } from "react";
import type { PrivacyEffective } from "@/lib/privacy-versions";
import { Policy20261212 } from "./policy-2026-12-12";
import { Policy20261213 } from "./policy-2026-12-13";
import { Policy20261223 } from "./policy-2026-12-23";

// 판마다 본문을 따로 둔다. 새 판을 낼 때 PRIVACY_VERSIONS 와 여기에 함께 더한다(빠지면 타입 오류).
export const PRIVACY_BODIES: Record<PrivacyEffective, () => ReactNode> = {
  "2026-12-23": Policy20261223,
  "2026-12-13": Policy20261213,
  "2026-12-12": Policy20261212,
};
