// 서버 로그(Vercel 런타임 로그)에 회원 데이터가 섞이지 않게, console 로 가는 오류를 정한 칸만 남기고 거른다(#149).
import { types } from "node:util";

const NAME_RE = /^[A-Za-z][A-Za-z0-9_.]{0,60}$/;
const CODE_RE = /^[A-Z0-9_]{2,40}$/;
const PG_FIELD_RE = /^[A-Za-z0-9_.$-]{1,100}$/;
const PG_FIELDS = [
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
const METHODS = ["error", "warn", "log", "info", "debug", "assert"] as const;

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

const DIGEST_RE = /^(?:[0-9]+|NEXT_[A-Z_]{1,40})$/;

// 첫 `;` 앞이 숫자나 `NEXT_` 표지일 때만 남긴다(그 밖은 값일 수 있어 버린다).
function digestOf(digest: string): string | null {
  const head = digest.split(";")[0];
  return DIGEST_RE.test(head) ? head : null;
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
    // pg(pg-protocol) DatabaseError(severity 문자열 + SQLSTATE code, #146). Neon 드라이버 오류 판별은 Neon 을 지우며 뺐다.
    const isPg =
      e.name === "error" &&
      typeof e.severity === "string" &&
      typeof e.code === "string" &&
      /^[0-9A-Z]{5}$/.test(e.code);
    if (isPg) {
      for (const key of PG_FIELDS) {
        const v = e[key];
        if (typeof v === "string" && PG_FIELD_RE.test(v)) {
          head.push(`${key}=${v}`);
        }
      }
    } else if (typeof e.code === "string" && CODE_RE.test(e.code)) {
      head.push(`code=${e.code}`);
    }
    const digest = typeof e.digest === "string" ? digestOf(e.digest) : null;
    if (digest !== null) head.push(`digest=${digest}`);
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
      // 프레임 줄은 위치(`파일:줄:칸`, `<anonymous>`, `native`)로 끝나는 `  at …` 줄이다. 메시지의 `  at 값` 줄이 프레임으로 읽히면 안 된다.
      // 메시지가 스택을 만든 뒤 바뀌었으면(Next 의 formatServerError) 옛 메시지 줄이 프레임 앞에 이어 붙어 있어 머리글로는 자를 수 없으므로,
      // 끝에서부터 이어진 줄 중 위치 모양인 것만 남긴다.
      const frameShape = /^\s+at .*(?::\d+:\d+\)?|<anonymous>\)|\(native\))$/;
      const all = stack.split("\n");
      const frames: string[] = [];
      for (let i = all.length - 1; i >= 0 && /^\s+at /.test(all[i]); i--) {
        if (frameShape.test(all[i])) frames.unshift(`    ${all[i].trim()}`);
      }
      lines.push(...frames);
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
  if (!isError(error)) return error === null ? "<null>" : `<${typeof error}>`;
  return errorLines(error, 0, new WeakSet()).join("\n");
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function placeholderOf(value: object): string {
  const ctor = (value as { constructor?: { name?: unknown } }).constructor;
  const name = typeof ctor?.name === "string" ? ctor.name : "";
  return `<${NAME_RE.test(name) ? name : "Object"}>`;
}

function scrubValue(
  value: unknown,
  depth: number,
  ancestors: WeakSet<object>,
  redactStrings = false,
): unknown {
  if (isError(value)) return scrubError(value);
  if (typeof value === "string") return redactStrings ? REMOVED : value;
  if (typeof value !== "object" || value === null) return value;
  const isArray = Array.isArray(value);
  const isMap = value instanceof Map;
  const isSet = value instanceof Set;
  // 일반 객체·배열·Map·Set 만 안을 들여다본다. 그 밖의 인스턴스는 안에 오류가 있어도 알 수 없으니 자리 표시로 바꾼다.
  if (!isArray && !isMap && !isSet && !isPlainObject(value)) {
    return placeholderOf(value);
  }
  if (ancestors.has(value)) return "[순환]";
  if (depth >= OBJECT_DEPTH) return "…(깊이 초과)";
  ancestors.add(value);
  try {
    const next = (v: unknown) =>
      scrubValue(v, depth + 1, ancestors, redactStrings);
    if (isArray) return value.map(next);
    if (isMap) {
      return new Map([...value].map(([k, v]) => [next(k), next(v)]));
    }
    if (isSet) return new Set([...value].map(next));
    const copy: Fields = {};
    for (const [k, v] of Object.entries(value)) copy[k] = next(v);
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
  let tail = text.slice(cut);
  // 첫 `"` 부터 마지막 `"` 까지(값 안의 `"` 포함)를 통째로 지운다. 닫는 따옴표가 없으면 끝까지.
  const first = tail.indexOf('"');
  if (first >= 0) {
    const last = tail.lastIndexOf('"');
    const count = tail.split('"').length - 1;
    // 따옴표가 홀수면 닫히지 않은 값이므로 끝까지 지운다.
    const end = last > first && count % 2 === 0 ? last + 1 : tail.length;
    tail = `${tail.slice(0, first)}"${REMOVED}"${tail.slice(end)}`;
  }
  const sep = tail.indexOf(": ");
  if (sep >= 0) tail = `${tail.slice(0, sep)}: ${REMOVED}`;
  return text.slice(0, cut) + tail;
}

/** console 인자 하나를 바꾼다. */
export function scrubArg(arg: unknown, redactStrings = false): unknown {
  if (typeof arg === "string") {
    if (arg.includes("[Better Auth]:")) return scrubBetterAuthText(arg);
    return redactStrings ? REMOVED : arg;
  }
  return scrubValue(arg, 0, new WeakSet(), redactStrings);
}

// Better Auth 는 `{ value: "<입력>", field }` 같은 값을 뒷 인자로 넘긴다. 태그 줄의 뒷 인자는 글자를 모두 지운다.
function scrubArgs(args: unknown[], skip: number): unknown[] {
  const tagged =
    typeof args[skip] === "string" && args[skip].includes("[Better Auth]:");
  return args.map((arg, i) =>
    i < skip ? arg : scrubArg(arg, tagged && i > skip),
  );
}

/** console 의 여섯 메서드(assert 는 첫 인자 조건을 그대로 둔다)를 감싼다. 같은 대상에 두 번 불러도 한 번만 감싼다. */
// options.onError: console.error 가 한 번 불릴 때마다(거르기가 실패해도) 한 번 부른다. 배포 뒤 오류 알림 지표용(#263,
// docs/superpowers/specs/2026-12-11-deploy-error-alerts-design.md). 콜백에는 아무것도 넘기지 않는다 — 오류 글자의 값은
// 회원 데이터일 수 있어 지표 속성으로 내보내지 않는다. 콜백이 던져도 로그는 이미 찍혔고 예외는 삼킨다.
// 다른 console 호출이 찍히는 도중에 안에서 불린 error 는 세지 않는다: Vercel 런타임은 warn 을 안에서 console.error 로
// 넘기는 것으로 보여(#263 배포 뒤, 경고 한 줄마다 지표가 1 올랐다) 그대로 두면 경고가 오류로 세진다.
export function installLogScrub(
  target: Pick<Console, "error" | "warn" | "log" | "info" | "debug" | "assert">,
  options: { onError?: () => void } = {},
): void {
  const marked = target as unknown as Record<symbol, unknown>;
  if (marked[INSTALLED]) return;
  marked[INSTALLED] = true;
  let depth = 0;
  for (const method of METHODS) {
    const original = target[method] as (...args: unknown[]) => void;
    if (typeof original !== "function") continue;
    const skip = method === "assert" ? 1 : 0;
    target[method] = (...args: unknown[]) => {
      let safe: unknown[];
      try {
        safe = scrubArgs(args, skip);
      } catch {
        safe = skip ? [args[0], SCRUB_FAILED] : [SCRUB_FAILED];
      }
      const outermost = depth === 0;
      depth++;
      try {
        original.apply(target, safe);
      } finally {
        depth--;
      }
      if (method === "error" && outermost) {
        try {
          options.onError?.();
        } catch {
          // 지표 때문에 로그를 부른 코드가 깨지면 안 된다.
        }
      }
    };
  }
}
