import { isIP } from "node:net";

// Vercel 문서(https://vercel.com/docs/headers/request-headers):
// "Vercel overwrites this header and does not forward external IPs to prevent IP spoofing." (x-forwarded-for)
// x-real-ip 는 "identical to the x-forwarded-for header" 라 둘 다 믿을 수 있다. x-real-ip 먼저, 없거나 비었거나
// IP 가 아니면(포트가 붙은 값 등) x-forwarded-for 첫 값. 둘 다 쓸 수 없으면 null.
export function pickClientIp(
  get: (name: string) => string | null,
): string | null {
  for (const name of ["x-real-ip", "x-forwarded-for"]) {
    const first = get(name)?.split(",")[0]?.trim() ?? "";
    if (isIP(first) !== 0) return first;
  }
  return null;
}

export type RecordType = "access" | "withdrawn";

const pad = (n: number) => String(n).padStart(2, "0");

export function recordObjectName(
  type: RecordType,
  at: Date,
  id: string,
): string {
  return `${type}/${at.getUTCFullYear()}/${pad(at.getUTCMonth() + 1)}/${pad(at.getUTCDate())}/${pad(at.getUTCHours())}/${id}.json`;
}

export function accessRecordBody(userId: string, ip: string, at: Date): string {
  return JSON.stringify({ type: "access", userId, ip, at: at.toISOString() });
}

export function withdrawnRecordBody(
  userId: string,
  email: string,
  at: Date,
): string {
  return JSON.stringify({
    type: "withdrawn",
    userId,
    email,
    at: at.toISOString(),
  });
}

export class AccessDedupe {
  private readonly seen = new Map<string, number>();

  private readonly windowMs: number;
  private readonly max: number;

  constructor(windowMs = 600_000, max = 10_000) {
    this.windowMs = windowMs;
    this.max = max;
  }

  private key(userId: string, ip: string): string {
    return JSON.stringify([userId, ip]);
  }

  claim(userId: string, ip: string, nowMs: number): boolean {
    const k = this.key(userId, ip);
    const last = this.seen.get(k);
    if (last !== undefined && nowMs - last < this.windowMs) return false;
    this.seen.delete(k); // 삽입 순서를 갱신
    this.seen.set(k, nowMs);
    while (this.seen.size > this.max) {
      const oldest = this.seen.keys().next().value;
      if (oldest === undefined) break;
      this.seen.delete(oldest);
    }
    return true;
  }

  release(userId: string, ip: string): void {
    this.seen.delete(this.key(userId, ip));
  }
}
