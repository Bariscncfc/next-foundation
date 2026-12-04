// Maps backend validation errors (P6 `ApiError.fieldErrors`) onto React Hook Form fields.
//
// Backend field names are untrusted input. A name is applied to the form only when it resolves to a
// form path the feature declared (`fields`, `aliases`, or `resolve`); everything else becomes a
// form-level message. Paths that try to reach object internals (`__proto__`, `constructor`,
// `prototype`) or are malformed are never used as field names.
import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";

import { type FieldError, isApiError } from "@/lib/api/errors";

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

export interface FieldErrorMappingOptions<TFieldValues extends FieldValues> {
  /** Form paths the backend may address directly, compared after segment normalization. */
  readonly fields?: readonly FieldPath<TFieldValues>[];
  /** Backend names (raw or normalized) that map to a differently named form path. */
  readonly aliases?: Readonly<Record<string, FieldPath<TFieldValues>>>;
  /**
   * Resolves paths `fields` cannot list, such as array items. Return a form path or `undefined`:
   * `([list, index, key]) => list === "items" && key === "qty" ? \`items.${Number(index)}.qty\` : undefined`
   */
  readonly resolve?: (segments: readonly string[]) => FieldPath<TFieldValues> | undefined;
  /** Segment normalization before matching. Default `toCamelCaseSegment`; pass `null` to disable. */
  readonly normalizeSegment?: ((segment: string) => string) | null;
  /** What to do with errors for unknown fields. Default `"form"` (shown as a form-level message). */
  readonly unknownFields?: "form" | "ignore";
  /** Used when a backend message is empty. */
  readonly fallbackMessage?: string;
  /**
   * Display message for a stable backend error `code` (`"too_short"`), for example a localized one.
   * Return `undefined` to keep the backend message. Codes are machine-readable and never shown.
   */
  readonly messageForCode?: (code: string, error: FieldError) => string | undefined;
}

export interface MappedFieldError<TFieldValues extends FieldValues> {
  readonly name: FieldPath<TFieldValues>;
  readonly message: string;
}

export interface MappedFieldErrors<TFieldValues extends FieldValues> {
  /** At most one message per form field (the first one the backend sent). */
  readonly fieldErrors: readonly MappedFieldError<TFieldValues>[];
  /** Form-level messages: errors without a field and, by default, errors for unknown fields. */
  readonly formErrors: readonly string[];
  /** Backend field names that could not be mapped (for diagnostics; never render them raw). */
  readonly unknownFields: readonly string[];
}

/** Maps P6 `FieldError`s to form paths. Pure: it does not touch the form. */
export function mapFieldErrors<TFieldValues extends FieldValues>(
  errors: readonly FieldError[],
  options: FieldErrorMappingOptions<TFieldValues> = {},
): MappedFieldErrors<TFieldValues> {
  const normalize =
    options.normalizeSegment === undefined ? toCamelCaseSegment : options.normalizeSegment;
  const fallback = options.fallbackMessage ?? DEFAULT_FIELD_ERROR_MESSAGE;
  const fieldErrors: MappedFieldError<TFieldValues>[] = [];
  const formErrors: string[] = [];
  const unknownFields: string[] = [];
  const assigned = new Set<string>();

  const addFormError = (message: string) => {
    if (!formErrors.includes(message)) formErrors.push(message);
  };

  for (const error of errors) {
    const byCode =
      error.code === undefined || error.code === ""
        ? undefined
        : options.messageForCode?.(error.code, error);
    const message = byCode ?? (error.message.trim() === "" ? fallback : error.message);
    const segments = parseFieldPath(error.field);

    if (segments !== undefined && segments.length === 0) {
      addFormError(message);
      continue;
    }

    const name = segments === undefined ? undefined : resolveName(error.field, segments);
    if (name === undefined) {
      unknownFields.push(error.field.slice(0, MAX_RAW_LENGTH));
      if (options.unknownFields !== "ignore") addFormError(message);
      continue;
    }
    if (assigned.has(name)) continue;
    assigned.add(name);
    fieldErrors.push({ name, message });
  }

  return { fieldErrors, formErrors, unknownFields };

  function resolveName(
    raw: string,
    segments: readonly string[],
  ): FieldPath<TFieldValues> | undefined {
    const normalized = normalize === null ? segments : segments.map(normalize);
    if (normalized.some((segment) => UNSAFE_SEGMENTS.has(segment))) return undefined;
    const key = normalized.join(".");
    const aliases = options.aliases;
    if (aliases !== undefined) {
      for (const candidate of [raw, key]) {
        if (Object.hasOwn(aliases, candidate)) return aliases[candidate];
      }
    }
    const listed = options.fields?.find((field) => field === key);
    if (listed !== undefined) return listed;
    return options.resolve?.(normalized);
  }
}

export interface ApplyFieldErrorsOptions {
  /** Focus the first field with an error. Default `true`. */
  readonly shouldFocus?: boolean;
  /** Key under `errors.root` for form-level messages. Default `"server"` (`errors.root.server`). */
  readonly rootKey?: string;
}

/** Writes mapped errors into the form with `setError` (`type: "server"`). */
export function applyFieldErrors<TFieldValues extends FieldValues>(
  setError: UseFormSetError<TFieldValues>,
  mapped: MappedFieldErrors<TFieldValues>,
  { shouldFocus = true, rootKey = "server" }: ApplyFieldErrorsOptions = {},
): void {
  mapped.fieldErrors.forEach(({ name, message }, index) => {
    setError(name, { type: "server", message }, { shouldFocus: shouldFocus && index === 0 });
  });
  if (mapped.formErrors.length > 0) {
    setError(`root.${rootKey}`, { type: "server", message: mapped.formErrors.join(" ") });
  }
}

export type SubmitErrorResult<TFieldValues extends FieldValues> =
  | {
      /** The backend rejected the values; the errors were written into the form. */
      readonly kind: "validation";
      readonly mapped: MappedFieldErrors<TFieldValues>;
    }
  | {
      /** Network, server, permission, or unexpected failure. Show `message` once (inline or toast). */
      readonly kind: "failure";
      readonly message: string;
      readonly reference: string | undefined;
      readonly status: number | undefined;
      readonly retryable: boolean;
    };

export interface HandleSubmitErrorOptions<TFieldValues extends FieldValues>
  extends FieldErrorMappingOptions<TFieldValues>, ApplyFieldErrorsOptions {
  /** HTTP statuses whose `fieldErrors` are validation results. Default 400, 409, and 422. */
  readonly validationStatuses?: readonly number[];
  /** Message for failures that are not API errors. Default `DEFAULT_SUBMIT_ERROR_MESSAGE`. */
  readonly submitErrorMessage?: string;
}

/**
 * Classifies a failed submission. Validation failures (an HTTP `ApiError` with field errors) are
 * mapped and written into the form; every other failure is returned as a safe message so the
 * feature can decide how to show it. Raw response bodies never reach the form.
 */
export function handleSubmitError<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>,
  options: HandleSubmitErrorOptions<TFieldValues> = {},
): SubmitErrorResult<TFieldValues> {
  const validationStatuses = options.validationStatuses ?? [400, 409, 422];
  if (
    isApiError(error) &&
    error.kind === "http" &&
    error.status !== undefined &&
    validationStatuses.includes(error.status) &&
    error.fieldErrors.length > 0
  ) {
    const mapped = mapFieldErrors(error.fieldErrors, options);
    applyFieldErrors(setError, mapped, options);
    return { kind: "validation", mapped };
  }
  return {
    kind: "failure",
    message: isApiError(error)
      ? error.message
      : (options.submitErrorMessage ?? DEFAULT_SUBMIT_ERROR_MESSAGE),
    reference: isApiError(error) ? error.requestId : undefined,
    status: isApiError(error) ? error.status : undefined,
    retryable: isApiError(error) ? error.retryable : false,
  };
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
