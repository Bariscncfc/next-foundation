// Redaction of credentials and private data before anything is logged or serialized for
// diagnostics. Values are matched by key name (headers, object properties, query parameters) and
// by well-known token shapes in free text (bearer credentials, JWTs, URL user info).
//
// Redaction is a safety net for logs, not an access control: never put secrets into errors on
// purpose, and never send redacted diagnostics to the browser (use `toSafeError` for that).

export const REDACTED = "[REDACTED]";

const MAX_DEPTH = 6;
const MAX_ENTRIES = 100;
const MAX_TEXT_LENGTH = 4_000;

// Keys whose values are credentials or personal data. Correlation identifiers (`requestId`,
// `traceId`, `x-request-id`) deliberately do not match.
const SENSITIVE_KEY =
  /(pass(word|wd|phrase)?|secret|token|api[-_]?key|auth(orization)?$|^authorization|cookie|session|credential|private[-_]?key|signature|csrf|xsrf|otp|^pin$|ssn|card[-_]?number|cvc|cvv|iban)/i;

/** Keys that could reach `Object.prototype` when copied onto a plain object. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor"]);

const TEXT_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  // Authorization header values: `Bearer <token>`, `Basic <base64>`.
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{6,}/gi, `$1 ${REDACTED}`],
  // JSON Web Tokens (three base64url segments, the first starting with `eyJ`).
  [/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g, REDACTED],
  // Credentials embedded in URLs: `https://user:password@host`.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${REDACTED}@`],
  // Sensitive parameters and assignments: `?access_token=...`, `&password=...`, `cookie: ...`.
  [
    /((?:^|[?&;,\s{"'])(?:access_token|refresh_token|id_token|token|api[_-]?key|key|secret|client_secret|password|passwd|code|signature|sig|cookie|set-cookie|session(?:_?id)?|authorization)["']?\s*[=:]\s*)[^&\s#;,"'}]+/gi,
    `$1${REDACTED}`,
  ],
];

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

/** Masks token shapes in free text (error messages, stack traces, URLs) and caps its length. */
export function redactText(text: string): string {
  let result = text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;
  for (const [pattern, replacement] of TEXT_PATTERNS) result = result.replace(pattern, replacement);
  return result;
}

/** Removes user info and masks sensitive query parameters. Unparseable input is text-redacted. */
export function redactUrl(value: string | URL): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return redactText(String(value));
  }
  if (url.username !== "" || url.password !== "") {
    url.username = "";
    url.password = "";
  }
  for (const name of [...new Set(url.searchParams.keys())]) {
    if (isSensitiveKey(name) || /^(code|key|sig)$/i.test(name))
      url.searchParams.set(name, REDACTED);
  }
  return url.toString();
}

type HeaderInput =
  | Headers
  | Iterable<readonly [string, string]>
  | Readonly<Record<string, string | readonly string[] | undefined>>;

/** Copies headers with credential-bearing values (`Authorization`, `Cookie`, API keys) masked. */
export function redactHeaders(headers: HeaderInput): Record<string, string> {
  const entries: Array<readonly [string, string | readonly string[] | undefined]> =
    headers instanceof Headers || Symbol.iterator in headers
      ? [...(headers as Iterable<readonly [string, string]>)]
      : Object.entries(headers);
  const result: Record<string, string> = {};
  for (const [rawName, value] of entries.slice(0, MAX_ENTRIES)) {
    const name = rawName.toLowerCase();
    if (value === undefined || UNSAFE_KEYS.has(name)) continue;
    const text = typeof value === "string" ? value : value.join(", ");
    result[name] = isSensitiveKey(name) ? REDACTED : redactText(text);
  }
  return result;
}

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return redactText(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (typeof value !== "object" || value === null) return value;

  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Truncated]";
  seen.add(value);

  if (value instanceof URL) return redactUrl(value);
  if (value instanceof Headers) return redactHeaders(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, MAX_ENTRIES).map((entry) => redactValue(entry, depth + 1, seen));
  }
  if (value instanceof Error) {
    const result: Record<string, unknown> = {
      name: value.name,
      message: redactText(value.message),
    };
    if (value.stack !== undefined) result.stack = redactText(value.stack);
    copyEntries(value, result, depth, seen);
    if (value.cause !== undefined) result.cause = redactValue(value.cause, depth + 1, seen);
    return result;
  }
  if (!isPlainObject(value)) return `[${value.constructor.name}]`;

  const result: Record<string, unknown> = {};
  copyEntries(value, result, depth, seen);
  return result;
}

function copyEntries(
  source: object,
  target: Record<string, unknown>,
  depth: number,
  seen: WeakSet<object>,
): void {
  for (const [key, entry] of Object.entries(source).slice(0, MAX_ENTRIES)) {
    if (UNSAFE_KEYS.has(key) || Object.hasOwn(target, key)) continue;
    const redacted = isSensitiveKey(key) ? REDACTED : redactValue(entry, depth + 1, seen);
    if (redacted !== undefined) target[key] = redacted;
  }
}

/**
 * Deep copy with sensitive keys masked, token shapes removed from strings, prototype keys dropped,
 * cycles and depth bounded, and class instances reduced to their name. Safe for `JSON.stringify`.
 */
export function redact(value: unknown): unknown {
  return redactValue(value, 0, new WeakSet());
}
