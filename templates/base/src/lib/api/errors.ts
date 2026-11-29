// Normalized API error model.
//
// Every failure of the HTTP client rejects with an `ApiError`. Its fields are deliberately limited
// to values that are safe to show or log: raw response bodies, request headers, credentials, and
// server-provided messages are never copied onto it. The original failure (a `TypeError` from
// `fetch`, a `ZodError`, a `DOMException`) stays available in `cause` for server-side diagnostics
// and is not part of `toJSON()`.

/** What went wrong. Use this (or a type guard) to decide how to react, never `message`. */
export type ApiErrorKind =
  /** The server answered with a non-2xx status. */
  | "http"
  /** No response was received (DNS, connection reset, CORS, offline, ...). */
  | "network"
  /** The operation deadline passed (including retries and body parsing). */
  | "timeout"
  /** The caller's `AbortSignal` was aborted. */
  | "cancelled"
  /** A successful response body could not be read or parsed. */
  | "parse"
  /** A successful response did not match the supplied schema. */
  | "response-validation"
  /** The request configuration is invalid; nothing was sent. */
  | "invalid-request";

/** A user-facing validation message for one input field. */
export interface FieldError {
  /** Field name or path (for example `email` or `items.0.quantity`). Empty for form-level errors. */
  readonly field: string;
  readonly message: string;
  readonly code?: string;
}

export interface ApiErrorInit {
  readonly kind: ApiErrorKind;
  /** Overrides the safe default message for the kind and status. Never pass raw server text. */
  readonly message?: string;
  readonly status?: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly retryable?: boolean;
  readonly retryAfterMs?: number;
  readonly fieldErrors?: readonly FieldError[];
  /** The `type` member of an RFC 9457 Problem Details document. */
  readonly problemType?: string;
  /** The original failure. Kept for diagnostics; never serialized. */
  readonly cause?: unknown;
}

/** Statuses for which a later attempt may succeed. Informational: it is not a retry decision. */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([408, 429, 502, 503, 504]);

const API_ERROR_BRAND = Symbol.for("next-foundation.ApiError");

export class ApiError extends Error {
  /** Brand that survives duplicated module instances (server and client bundles). */
  readonly [API_ERROR_BRAND] = true;
  readonly kind: ApiErrorKind;
  /** HTTP status when a response was received. */
  readonly status: number | undefined;
  /** Application error code supplied by the backend, when it matches a safe format. */
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  /** Whether repeating the request later may succeed (transient failure). */
  readonly retryable: boolean;
  /** Parsed `Retry-After` in milliseconds, when the server sent one. */
  readonly retryAfterMs: number | undefined;
  readonly fieldErrors: readonly FieldError[];
  readonly problemType: string | undefined;

  constructor(init: ApiErrorInit) {
    super(
      init.message ?? defaultMessage(init.kind, init.status),
      init.cause === undefined ? undefined : { cause: init.cause },
    );
    this.name = "ApiError";
    this.kind = init.kind;
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.retryable =
      init.retryable ??
      (init.kind === "network" ||
        init.kind === "timeout" ||
        (init.kind === "http" && init.status !== undefined && TRANSIENT_STATUSES.has(init.status)));
    this.retryAfterMs = init.retryAfterMs;
    this.fieldErrors = init.fieldErrors ?? [];
    this.problemType = init.problemType;
  }

  /** Safe fields only: no `cause`, stack trace, or response body. */
  toJSON(): SerializedApiError {
    return {
      name: this.name,
      kind: this.kind,
      message: this.message,
      status: this.status,
      code: this.code,
      requestId: this.requestId,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
      fieldErrors: this.fieldErrors,
      problemType: this.problemType,
    };
  }
}

export interface SerializedApiError {
  readonly name: string;
  readonly kind: ApiErrorKind;
  readonly message: string;
  readonly status: number | undefined;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly retryable: boolean;
  readonly retryAfterMs: number | undefined;
  readonly fieldErrors: readonly FieldError[];
  readonly problemType: string | undefined;
}

// ---------------------------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------------------------

export function isApiError(value: unknown): value is ApiError {
  return (
    value instanceof ApiError ||
    (typeof value === "object" &&
      value !== null &&
      API_ERROR_BRAND in value &&
      value[API_ERROR_BRAND] === true)
  );
}

export type HttpApiError = ApiError & { readonly kind: "http"; readonly status: number };

export function isHttpError(value: unknown): value is HttpApiError {
  return isApiError(value) && value.kind === "http" && value.status !== undefined;
}

export function isNetworkError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "network";
}

export function isTimeoutError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "timeout";
}

export function isCancelledError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "cancelled";
}

export function isParseError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "parse";
}

export function isResponseValidationError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "response-validation";
}

export function isInvalidRequestError(value: unknown): value is ApiError {
  return isApiError(value) && value.kind === "invalid-request";
}

// ---------------------------------------------------------------------------------------------
// Construction helpers
// ---------------------------------------------------------------------------------------------

/** Configuration error. Messages describe the problem and never echo URLs, headers, or bodies. */
export function invalidRequest(message: string, cause?: unknown): ApiError {
  return new ApiError({ kind: "invalid-request", message, cause });
}

export function defaultMessage(kind: ApiErrorKind, status?: number): string {
  switch (kind) {
    case "network":
      return "The network request failed.";
    case "timeout":
      return "The request timed out.";
    case "cancelled":
      return "The request was cancelled.";
    case "parse":
      return "The response could not be read.";
    case "response-validation":
      return "The response did not match the expected format.";
    case "invalid-request":
      return "The request configuration is invalid.";
    case "http":
      return httpMessage(status);
  }
}

function httpMessage(status: number | undefined): string {
  switch (status) {
    case 400:
      return "The request was invalid.";
    case 401:
      return "Authentication is required.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 408:
      return "The request timed out.";
    case 409:
      return "The request conflicts with the current state of the resource.";
    case 422:
      return "The submitted data could not be processed.";
    case 429:
      return "Too many requests. Please try again later.";
    default:
      return status !== undefined && status >= 500
        ? "The server encountered an error."
        : "The request failed.";
  }
}

// ---------------------------------------------------------------------------------------------
// HTTP error normalization (status, Problem Details, backend adapters)
// ---------------------------------------------------------------------------------------------

/** Optional fields a backend adapter can contribute. They override the generic normalization. */
export interface ErrorDetails {
  readonly message?: string;
  readonly code?: string;
  readonly fieldErrors?: readonly FieldError[];
  readonly requestId?: string;
}

export interface ErrorAdapterInput {
  readonly status: number;
  readonly headers: Headers;
  /** The parsed JSON error body, or `undefined` for empty, non-JSON, or oversized bodies. */
  readonly body: unknown;
}

/**
 * Maps a backend-specific error format to `ErrorDetails`. Whatever it returns is trusted: only
 * return text that is safe to show. A throwing adapter is not caught (its error propagates).
 */
export type ErrorAdapter = (input: ErrorAdapterInput) => ErrorDetails | undefined;

const SAFE_TOKEN = /^[A-Za-z0-9_.:/-]{1,100}$/;
const SAFE_REQUEST_ID = /^[A-Za-z0-9_.:-]{1,128}$/;

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;
const MAX_FIELD_ERRORS = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(CONTROL_CHARACTERS, " ").trim();
  return cleaned.length === 0 ? undefined : cleaned.slice(0, maxLength);
}

export function readRequestId(headers: Headers, headerName: string): string | undefined {
  const value = headers.get(headerName)?.trim();
  return value !== undefined && SAFE_REQUEST_ID.test(value) ? value : undefined;
}

function safeToken(value: unknown): string | undefined {
  return typeof value === "string" && SAFE_TOKEN.test(value) ? value : undefined;
}

function pathToField(value: unknown): string {
  if (Array.isArray(value)) return value.map(String).join(".").slice(0, 200);
  return cleanText(value, 200) ?? "";
}

function fieldErrorFromEntry(entry: unknown, fallbackField = ""): FieldError | undefined {
  if (typeof entry === "string") {
    const message = cleanText(entry, 300);
    return message === undefined ? undefined : { field: fallbackField, message };
  }
  if (!isRecord(entry)) return undefined;
  const message =
    cleanText(entry.message, 300) ?? cleanText(entry.detail, 300) ?? cleanText(entry.reason, 300);
  if (message === undefined) return undefined;
  const field =
    pathToField(entry.field ?? entry.name ?? entry.pointer ?? entry.path) || fallbackField;
  const code = safeToken(entry.code);
  return code === undefined ? { field, message } : { field, message, code };
}

/**
 * Normalizes the common field-error shapes into `FieldError[]`:
 * an array of `{ field | name | pointer | path, message | detail | reason, code? }`, or a record
 * of `field -> message | message[]` (ASP.NET Core, Laravel, DRF style).
 */
function readFieldErrors(...candidates: unknown[]): FieldError[] {
  const result: FieldError[] = [];
  const push = (error: FieldError | undefined) => {
    if (error !== undefined && result.length < MAX_FIELD_ERRORS) result.push(error);
  };

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      for (const entry of candidate) push(fieldErrorFromEntry(entry));
    } else if (isRecord(candidate)) {
      for (const [field, value] of Object.entries(candidate)) {
        const entries: unknown[] = Array.isArray(value) ? value : [value];
        for (const entry of entries) push(fieldErrorFromEntry(entry, field.slice(0, 200)));
      }
    }
  }
  return result;
}

interface ProblemFields {
  problemType?: string;
  code?: string;
  requestId?: string;
  fieldErrors: FieldError[];
}

/**
 * Reads the safe subset of an RFC 9457 Problem Details document (also compatible with RFC 7807):
 * `type`, a `code` extension, an `errors` extension or the RFC example `invalid-params`, and a
 * request identifier. `title`, `detail`, and `instance` are never copied: they are server-authored
 * text that may contain internal details. Use an `ErrorAdapter` to opt in to them.
 */
function readProblemFields(body: unknown): ProblemFields {
  if (!isRecord(body)) return { fieldErrors: [] };
  const type = cleanText(body.type, 2048);
  const requestId = safeRequestIdValue(body.requestId) ?? safeRequestIdValue(body.request_id);
  return {
    ...(type !== undefined && type !== "about:blank" ? { problemType: type } : {}),
    ...(safeToken(body.code) !== undefined ? { code: safeToken(body.code) } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
    fieldErrors: readFieldErrors(
      body.errors,
      body["invalid-params"],
      body.invalid_params,
      body.invalidParams,
    ),
  };
}

function safeRequestIdValue(value: unknown): string | undefined {
  return typeof value === "string" && SAFE_REQUEST_ID.test(value) ? value : undefined;
}

export interface HttpErrorInput {
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
  readonly requestIdHeader: string;
  readonly retryAfterMs: number | undefined;
  readonly adapter: ErrorAdapter | undefined;
}

/** Builds the `ApiError` for a non-2xx response. Precedence: adapter, Problem Details, status. */
export function createHttpError(input: HttpErrorInput): ApiError {
  const problem = readProblemFields(input.body);
  const adapted = input.adapter?.({
    status: input.status,
    headers: input.headers,
    body: input.body,
  });
  const fieldErrors = adapted?.fieldErrors ?? problem.fieldErrors;
  return new ApiError({
    kind: "http",
    status: input.status,
    message: adapted?.message,
    code: adapted?.code ?? problem.code,
    requestId:
      adapted?.requestId ??
      readRequestId(input.headers, input.requestIdHeader) ??
      problem.requestId,
    retryAfterMs: input.retryAfterMs,
    fieldErrors,
    problemType: problem.problemType,
  });
}

/** Describes schema issues by path and code only: messages can quote received values. */
export function toResponseFieldErrors(
  issues: ReadonlyArray<{ readonly path: ReadonlyArray<PropertyKey>; readonly code?: string }>,
): FieldError[] {
  return issues.slice(0, MAX_FIELD_ERRORS).map((issue) => ({
    field: issue.path.map(String).join(".").slice(0, 200),
    message: "The value did not match the expected format.",
    ...(issue.code === undefined ? {} : { code: issue.code }),
  }));
}
