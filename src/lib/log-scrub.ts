// 서버 로그(Vercel 런타임 로그)에 회원 데이터가 섞이지 않게, console 로 가는 오류를 정한 칸만 남기고 거른다(#149).
import { types } from "node:util";

const NAME_RE = /^[A-Za-z][A-Za-z0-9_.]{0,60}$/;
const CODE_RE = /^[A-Z0-9_]{2,40}$/;
const NEON_FIELD_RE = /^[A-Za-z0-9_.$-]{1,100}$/;
const NEON_FIELDS = [
  "code",
  "constraint",
  "table",
  "column",
  "schema",
  "dataType",
] as const;
const QUERY_MAX = 1000;
const CAUSE_DEPTH = 5;
const OBJECT_DEPTH = 3;
const REMOVED = "…(지움)";
const SCRUB_FAILED = "[log-scrub] 거르기 실패";
const INSTALLED = Symbol.for("trip-planner.log-scrub.installed");
const METHODS = ["error", "warn", "log", "info", "debug"] as const;

/** 메시지가 로그에 남는 유일한 오류. 코드에 적힌 고정 문구만 넣는다(값을 끼우지 않는다). */
export class LoggableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoggableError";
  }
}

type Fields = Record<string, unknown>;

function isError(value: unknown): value is Error {
  return types.isNativeError(value) || value instanceof Error;
}

function digestOf(digest: string): string {
  return /^\d+$/.test(digest) ? digest : digest.split(";")[0];
}

function errorLines(
  error: Error,
  depth: number,
  ancestors: WeakSet<object>,
): string[] {
  if (ancestors.has(error)) return ["[순환]"];
  if (depth > CAUSE_DEPTH) return ["…(깊이 초과)"];
  ancestors.add(error);
  try {
    const e = error as unknown as Fields;
    const name =
      typeof e.name === "string" && NAME_RE.test(e.name) ? e.name : "Error";
    const head = [name];
    const isNeon = e.name === "NeonDbError";
    if (isNeon) {
      for (const key of NEON_FIELDS) {
        const v = e[key];
        if (typeof v === "string" && NEON_FIELD_RE.test(v)) {
          head.push(`${key}=${v}`);
        }
      }
    } else if (typeof e.code === "string" && CODE_RE.test(e.code)) {
      head.push(`code=${e.code}`);
    }
    if (typeof e.digest === "string") head.push(`digest=${digestOf(e.digest)}`);
    const lines = [head.join(" ")];

    // Drizzle 오류는 이름이 Error 라 문자열 query 와 배열 params 로 판별한다.
    if (typeof e.query === "string" && Array.isArray(e.params)) {
      lines.push(`  query: ${e.query.slice(0, QUERY_MAX)}`);
    }
    if (error instanceof LoggableError) {
      lines.push(`  message: ${error.message}`);
    }
    const stack = e.stack;
    if (typeof stack === "string") {
      for (const line of stack.split("\n")) {
        if (/^\s+at /.test(line)) lines.push(`    ${line.trim()}`);
      }
    }

    const nest = (label: string, value: unknown) => {
      const sub = isError(value)
        ? errorLines(value, depth + 1, ancestors)
        : [`<${typeof value}>`];
      lines.push(`  ${label}: ${sub[0]}`);
      for (const l of sub.slice(1)) lines.push(`  ${l}`);
    };
    if ("cause" in error) nest("cause", e.cause);
    if (error instanceof AggregateError) {
      error.errors.forEach((inner, i) => {
        nest(`errors[${i}]`, inner);
      });
    }
    return lines;
  } finally {
    ancestors.delete(error);
  }
}

/** 오류 하나를 정한 칸만 남긴 여러 줄 글자로 바꾼다. */
export function scrubError(error: unknown): string {
  return errorLines(error as Error, 0, new WeakSet()).join("\n");
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function scrubValue(
  value: unknown,
  depth: number,
  ancestors: WeakSet<object>,
): unknown {
  if (isError(value)) return scrubError(value);
  if (typeof value !== "object" || value === null) return value;
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) return value;
  if (ancestors.has(value)) return "[순환]";
  if (depth >= OBJECT_DEPTH) return value;
  ancestors.add(value);
  try {
    if (isArray) return value.map((v) => scrubValue(v, depth + 1, ancestors));
    const copy: Fields = {};
    for (const [k, v] of Object.entries(value)) {
      copy[k] = scrubValue(v, depth + 1, ancestors);
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

/** Better Auth 줄: 태그 뒤에서 큰따옴표 안과 첫 `: ` 뒤를 지운다. */
export function scrubBetterAuthText(text: string): string {
  const tag = "[Better Auth]:";
  const at = text.indexOf(tag);
  if (at < 0) return text;
  const cut = at + tag.length;
  let tail = text.slice(cut).replace(/"[^"]*("|$)/g, `"${REMOVED}"`);
  const sep = tail.indexOf(": ");
  if (sep >= 0) tail = `${tail.slice(0, sep)}: ${REMOVED}`;
  return text.slice(0, cut) + tail;
}

/** console 인자 하나를 바꾼다. */
export function scrubArg(arg: unknown): unknown {
  if (typeof arg === "string") {
    return arg.includes("[Better Auth]:") ? scrubBetterAuthText(arg) : arg;
  }
  return scrubValue(arg, 0, new WeakSet());
}

/** console 의 다섯 메서드를 감싼다. 같은 대상에 두 번 불러도 한 번만 감싼다. */
export function installLogScrub(
  target: Pick<Console, "error" | "warn" | "log" | "info" | "debug">,
): void {
  const marked = target as unknown as Record<symbol, unknown>;
  if (marked[INSTALLED]) return;
  marked[INSTALLED] = true;
  for (const method of METHODS) {
    const original = target[method] as (...args: unknown[]) => void;
    target[method] = (...args: unknown[]) => {
      let safe: unknown[];
      try {
        safe = args.map(scrubArg);
      } catch {
        safe = [SCRUB_FAILED];
      }
      original.apply(target, safe);
    };
  }
}
