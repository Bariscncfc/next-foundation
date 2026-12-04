// Safe error normalization shared by error boundaries, Route Handlers, and Server Actions.
//
// Only errors whose fields are safe by construction contribute details: the networking layer's
// `ApiError` and the authentication layer's `AuthenticationError` (recognized by its brand, so this
// module does not depend on the auth module). Everything else becomes a generic `unexpected` error:
// its message, stack, and properties never reach a response or the browser.
interface FieldError {
  readonly field: string;
  readonly message: string;
  readonly code?: string;
}

export type SafeErrorKind =
  | "validation"
  | "unauthenticated"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "rate-limited"
  | "timeout"
  | "network"
  | "cancelled"
  | "unavailable"
  | "server"
  | "unexpected";

/** What may leave the server or be shown to a user. JSON-serializable. */
export interface SafeError {
  readonly kind: SafeErrorKind;
  readonly status: number;
  /** Generic English sentence. Interfaces translate `kind` instead of showing it. */
  readonly message: string;
  readonly code?: string;
  /** Backend or request correlation id, for support. */
  readonly requestId?: string;
  /** Next.js server error digest (matches the server log entry). */
  readonly digest?: string;
  /** Repeating the operation may succeed. Drives retry actions. */
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly fieldErrors: readonly FieldError[];
}

const API_ERROR_BRAND = Symbol.for("next-foundation.ApiError");
const AUTH_ERROR_BRAND = Symbol.for("next-foundation.AuthenticationError");
const SAFE_DIGEST = /^[A-Za-z0-9_.:-]{1,128}$/;

const MESSAGES: Readonly<Record<SafeErrorKind, string>> = {
  validation: "The submitted data is invalid.",
  unauthenticated: "Authentication is required.",
  forbidden: "You do not have permission to perform this action.",
  "not-found": "The requested resource was not found.",
  conflict: "The request conflicts with the current state of the resource.",
  "rate-limited": "Too many requests. Please try again later.",
  timeout: "The request timed out.",
  network: "The network request failed.",
  cancelled: "The request was cancelled.",
  unavailable: "The service is temporarily unavailable.",
  server: "The server encountered an error.",
  unexpected: "An unexpected error occurred.",
};

export function kindForStatus(status: number): SafeErrorKind {
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 404 || status === 410) return "not-found";
  if (status === 408) return "timeout";
  if (status === 409) return "conflict";
  if (status === 429) return "rate-limited";
  if (status === 499) return "cancelled";
  if (status === 502 || status === 503 || status === 504) return "unavailable";
  if (status >= 500) return "server";
  return "unexpected";
}

interface BrandedSafeFields {
  readonly kind: string;
  readonly status: number;
  readonly message: string;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly retryable: boolean;
  readonly retryAfterMs: number | undefined;
  readonly fieldErrors: readonly FieldError[];
}

function isApiError(
  value: unknown,
): value is Omit<BrandedSafeFields, "status"> & { readonly status?: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    API_ERROR_BRAND in value &&
    value[API_ERROR_BRAND] === true
  );
}

function isAuthErrorLike(value: unknown): value is { toJSON(): BrandedSafeFields } {
  return (
    typeof value === "object" &&
    value !== null &&
    AUTH_ERROR_BRAND in value &&
    (value as Record<PropertyKey, unknown>)[AUTH_ERROR_BRAND] === true &&
    typeof (value as { toJSON?: unknown }).toJSON === "function"
  );
}

function readDigest(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
  const { digest } = error;
  return typeof digest === "string" && SAFE_DIGEST.test(digest) ? digest : undefined;
}

function compact(error: SafeError): SafeError {
  return Object.fromEntries(
    Object.entries(error).filter(([, value]) => value !== undefined),
  ) as unknown as SafeError;
}

/** Normalizes any thrown value into a `SafeError`. Never copies unknown messages or stacks. */
export function toSafeError(error: unknown): SafeError {
  const digest = readDigest(error);

  if (isApiError(error)) {
    const kind: SafeErrorKind =
      error.kind === "http" && error.status !== undefined
        ? kindForStatus(error.status)
        : error.kind === "network" || error.kind === "timeout" || error.kind === "cancelled"
          ? error.kind
          : "unexpected";
    return compact({
      kind,
      status: error.status ?? (kind === "timeout" ? 504 : kind === "network" ? 503 : 500),
      // ApiError messages are generic by construction (never server-authored text).
      message: error.message,
      code: error.code,
      requestId: error.requestId,
      digest,
      retryable: error.retryable,
      retryAfterMs: error.retryAfterMs,
      fieldErrors: error.fieldErrors,
    });
  }

  if (isAuthErrorLike(error)) {
    const safe = error.toJSON();
    const kind = safe.kind === "csrf-rejected" ? "forbidden" : kindForStatus(safe.status);
    return compact({
      kind,
      status: safe.status,
      message: safe.message,
      code: safe.code,
      requestId: safe.requestId,
      digest,
      retryable: safe.retryable,
      retryAfterMs: safe.retryAfterMs,
      fieldErrors: safe.fieldErrors,
    });
  }

  // A server error forwarded to an error boundary: Next.js replaces its message in production and
  // keeps the digest that identifies the server log entry. Retrying re-renders the segment.
  return compact({
    kind: digest === undefined ? "unexpected" : "server",
    status: 500,
    message: MESSAGES[digest === undefined ? "unexpected" : "server"],
    digest,
    retryable: true,
    fieldErrors: [],
  });
}

/** The identifier a user can quote to support: the request id, else the server digest. */
export function errorReference(error: SafeError): string | undefined {
  return error.requestId ?? error.digest;
}

export function defaultSafeErrorMessage(kind: SafeErrorKind): string {
  return MESSAGES[kind];
}
