// Generic React Hook Form error helpers. No API module dependency — always staged with forms.
// Backend `ApiError` mapping lives in `field-errors.api.ts` (condition `has:api`).

const UNSAFE_SEGMENTS: ReadonlySet<string> = new Set(["__proto__", "prototype", "constructor"]);
const SEGMENT_PATTERN = /^[A-Za-z0-9_$-]{1,64}$/;
const MAX_DEPTH = 8;
const MAX_RAW_LENGTH = 200;

export const DEFAULT_FIELD_ERROR_MESSAGE = "This value is not valid.";
export const DEFAULT_SUBMIT_ERROR_MESSAGE = "Something went wrong. Please try again.";

/** Converts `PascalCase`, `snake_case`, and `kebab-case` segments to `camelCase` (`ID` -> `id`). */
export function toCamelCaseSegment(segment: string): string {
  if (/^\d+$/.test(segment)) return segment;
  const words = segment.split(/[_-]+/).filter((word) => word !== "");
  return words
    .map((word, index) => {
      if (index > 0) return word.charAt(0).toUpperCase() + word.slice(1);
      if (word === word.toUpperCase()) return word.toLowerCase();
      // Lowercase a leading run of capitals, keeping the last one when a lowercase letter follows:
      // "URLValue" -> "urlValue", "Email" -> "email".
      const run = /^[A-Z]+/.exec(word)?.[0] ?? "";
      if (run.length <= 1) return word.charAt(0).toLowerCase() + word.slice(1);
      return run.slice(0, -1).toLowerCase() + word.slice(run.length - 1);
    })
    .join("");
}

/**
 * Splits a backend field identifier into path segments. Accepts dotted paths (`items.0.qty`),
 * bracket indexes (`Items[0].Qty`, ASP.NET Core), JSON Pointers (`/items/0/qty`, `#/items/0`), and
 * JSONPath-like prefixes (`$.items[0]`). Returns `[]` for a form-level error (empty name or `$`) and
 * `undefined` for anything malformed or unsafe.
 */
export function parseFieldPath(raw: string): string[] | undefined {
  if (raw.length > MAX_RAW_LENGTH) return undefined;
  let path = raw.trim();
  if (path === "" || path === "$" || path === "#" || path === "/") return [];

  let segments: string[];
  if (path.startsWith("#/") || path.startsWith("/")) {
    path = path.startsWith("#") ? path.slice(2) : path.slice(1);
    segments = path
      .split("/")
      .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
  } else {
    if (path.startsWith("$.")) path = path.slice(2);
    else if (path.startsWith("$[")) path = path.slice(1);
    segments = path
      .replace(/\[(\d+)\]/g, ".$1")
      .replace(/^\./, "")
      .split(".");
  }

  if (segments.length === 0 || segments.length > MAX_DEPTH) return undefined;
  for (const segment of segments) {
    if (!SEGMENT_PATTERN.test(segment) || UNSAFE_SEGMENTS.has(segment)) return undefined;
  }
  return segments;
}

/** True when any normalized path segment would reach object internals. */
export function hasUnsafePathSegment(segments: readonly string[]): boolean {
  return segments.some((segment) => UNSAFE_SEGMENTS.has(segment));
}

export interface FlatFormError {
  /** Dotted path (`milestones.0.title`, `root.server`). */
  readonly name: string;
  readonly message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Flattens React Hook Form's nested `errors` object (objects, field arrays, `root` errors) into a
 * list in field order, for an error summary. DOM references (`ref`) are skipped.
 */
export function flattenFormErrors(errors: unknown): FlatFormError[] {
  const result: FlatFormError[] = [];
  const visit = (node: unknown, path: string, depth: number) => {
    if (!isRecord(node) || depth > MAX_DEPTH + 2) return;
    if (typeof node.type === "string" && typeof node.message === "string") {
      if (node.message !== "") result.push({ name: path, message: node.message });
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === "ref" || key === "types" || key === "type" || key === "message") continue;
      visit(child, path === "" ? key : `${path}.${key}`, depth + 1);
    }
  };
  visit(errors, "", 0);
  return result;
}

// Object-valued fields (a date range, a field array) can carry their error on a nested key, so the
// field-level message falls back to the first nested message.
export function firstErrorMessage(error: unknown): string | undefined {
  return flattenFormErrors(error)[0]?.message;
}

/** Cap used when truncating unknown backend field names for diagnostics. */
export const FIELD_ERROR_MAX_RAW_LENGTH = MAX_RAW_LENGTH;
