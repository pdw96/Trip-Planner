import "server-only";
import { kakaoMapsActive } from "./privacy-versions";
import { kakaoMapsEnabledFor } from "./trip-kind";

// 카카오 기능이 켜졌는지의 단 하나의 판단. 프로덕션은 처리방침 표지만, 그 밖은 KAKAO_MAPS_DEV=1 도 켠다.
export function kakaoMapsEnabled(now?: Date): boolean {
  return kakaoMapsEnabledFor({
    vercelEnv: process.env.VERCEL_ENV,
    devFlag: process.env.KAKAO_MAPS_DEV,
    policyActive: kakaoMapsActive(now),
  });
}
