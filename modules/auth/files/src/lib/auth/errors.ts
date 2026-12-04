// Normalized authentication and authorization error model.
//
// Like `ApiError` in `src/lib/api/errors.ts`, `AuthenticationError` exposes only user-safe
// messages and structured error kinds. Credentials, tokens, raw backend error bodies, account
// existence hints, URLs, and stack traces are never serialized into `toJSON()`.
import type { FieldError } from "@/lib/api/errors";
import { isApiError } from "@/lib/api/errors";

export type AuthenticationErrorKind =
  /** Login credentials were rejected. Uniform message prevents account enumeration. */
  | "invalid-credentials"
  /** Caller has no active verified session (HTTP 401 semantics). */
  | "unauthenticated"
  /** Session or access token expired and must be renewed or re-authenticated. */
  | "session-expired"
  /** Caller is authenticated but lacks the required role or permission (HTTP 403 semantics). */
  | "unauthorized"
  /** Refresh credentials were rejected or revoked by the backend. */
  | "refresh-rejected"
  /** State-changing request failed Origin, Referer, method, or CSRF token verification. */
  | "csrf-rejected"
  /** Submitted login or auth parameters failed validation before calling the backend. */
  | "invalid-input"
  /** Required server authentication configuration is missing or invalid. */
  | "invalid-configuration"
  /** Encrypted cookie payload exceeds safe browser Set-Cookie size limits. */
  | "session-too-large"
  /** Rate limit reported by the authentication backend (HTTP 429). */
  | "rate-limited"
  /** Temporary upstream network, timeout, or 5xx outage (distinct from invalid session). */
  | "unavailable"
  /** Operation aborted via `AbortSignal`. */
  | "cancelled"
  /** Malformed upstream response or unexpected adapter failure. */
  | "unexpected";

export interface AuthenticationErrorInit {
  readonly kind: AuthenticationErrorKind;
  /** Safe user-facing message override. Never pass raw backend messages or secrets. */
  readonly message?: string;
  readonly status?: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly retryable?: boolean;
  readonly retryAfterMs?: number;
  readonly fieldErrors?: readonly FieldError[];
  /** Diagnostic cause retained on the server only; excluded from `toJSON()`. */
  readonly cause?: unknown;
}

export interface SerializedAuthenticationError {
  readonly name: string;
  readonly kind: AuthenticationErrorKind;
  readonly message: string;
  readonly status: number;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly retryable: boolean;
  readonly retryAfterMs: number | undefined;
  readonly fieldErrors: readonly FieldError[];
}

const AUTH_ERROR_BRAND = Symbol.for("next-foundation.AuthenticationError");

export function defaultAuthErrorStatus(kind: AuthenticationErrorKind): number {
  switch (kind) {
    case "invalid-input":
      return 400;
    case "invalid-credentials":
    case "unauthenticated":
    case "session-expired":
    case "refresh-rejected":
      return 401;
    case "unauthorized":
    case "csrf-rejected":
      return 403;
    case "rate-limited":
      return 429;
    case "unavailable":
      return 503;
    case "cancelled":
      return 499;
    case "invalid-configuration":
    case "session-too-large":
    case "unexpected":
      return 500;
  }
}

export function defaultAuthErrorMessage(kind: AuthenticationErrorKind): string {
  switch (kind) {
    case "invalid-credentials":
      return "Invalid credentials.";
    case "unauthenticated":
      return "Authentication is required.";
    case "session-expired":
      return "Your session has expired. Please sign in again.";
    case "unauthorized":
      return "You do not have permission to perform this action.";
    case "refresh-rejected":
      return "Your session could not be renewed. Please sign in again.";
    case "csrf-rejected":
      return "The request could not be verified. Refresh the page and try again.";
    case "invalid-input":
      return "Please check the submitted details and try again.";
    case "invalid-configuration":
      return "Authentication is not configured for this application.";
    case "session-too-large":
      return "Session data exceeds browser cookie size limits. Use an opaque session or server-side SessionStore.";
    case "rate-limited":
      return "Too many authentication attempts. Please wait and try again.";
    case "unavailable":
      return "The authentication service is temporarily unavailable. Please try again.";
    case "cancelled":
      return "The authentication request was cancelled.";
    case "unexpected":
      return "Authentication could not be completed. Please try again.";
  }
}

export class AuthenticationError extends Error {
  readonly [AUTH_ERROR_BRAND] = true;
  readonly kind: AuthenticationErrorKind;
  readonly status: number;
  readonly code: string | undefined;
  readonly requestId: string | undefined;
  readonly retryable: boolean;
  readonly retryAfterMs: number | undefined;
  readonly fieldErrors: readonly FieldError[];

  constructor(init: AuthenticationErrorInit) {
    super(
      init.message ?? defaultAuthErrorMessage(init.kind),
      init.cause === undefined ? undefined : { cause: init.cause },
    );
    this.name = "AuthenticationError";
    this.kind = init.kind;
    this.status = init.status ?? defaultAuthErrorStatus(init.kind);
    this.code = init.code;
    this.requestId = init.requestId;
    this.retryable =
      init.retryable ?? (init.kind === "unavailable" || init.kind === "rate-limited");
    this.retryAfterMs = init.retryAfterMs;
    this.fieldErrors = init.fieldErrors ?? [];
  }

  toJSON(): SerializedAuthenticationError {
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
    };
  }
}

export function isAuthenticationError(value: unknown): value is AuthenticationError {
  return (
    value instanceof AuthenticationError ||
    (typeof value === "object" &&
      value !== null &&
      AUTH_ERROR_BRAND in value &&
      value[AUTH_ERROR_BRAND] === true)
  );
}

export function isUnauthenticatedError(value: unknown): value is AuthenticationError {
  return (
    isAuthenticationError(value) &&
    (value.kind === "unauthenticated" ||
      value.kind === "session-expired" ||
      value.kind === "refresh-rejected")
  );
}

export function isUnauthorizedError(value: unknown): value is AuthenticationError {
  return isAuthenticationError(value) && value.kind === "unauthorized";
}

export function isTemporaryAuthError(value: unknown): value is AuthenticationError {
  return isAuthenticationError(value) && value.kind === "unavailable";
}

export function isCsrfError(value: unknown): value is AuthenticationError {
  return isAuthenticationError(value) && value.kind === "csrf-rejected";
}

/**
 * Normalizes an `ApiError` or unknown exception thrown during an adapter operation into a safe
 * `AuthenticationError`. Login errors deliberately collapse `400`/`401`/`403`/`404`/`422` into
 * `"invalid-credentials"` so user enumeration hints never reach callers.
 */
export function normalizeAdapterError(
  error: unknown,
  operation: "login" | "session" | "refresh" | "logout",
): AuthenticationError {
  if (isAuthenticationError(error)) return error;

  if (isApiError(error)) {
    const meta = {
      requestId: error.requestId,
      retryAfterMs: error.retryAfterMs,
      cause: error,
    };

    if (error.kind === "cancelled") {
      return new AuthenticationError({ kind: "cancelled", ...meta });
    }
    if (error.kind === "network" || error.kind === "timeout") {
      return new AuthenticationError({ kind: "unavailable", retryable: true, ...meta });
    }
    if (error.kind === "parse" || error.kind === "response-validation") {
      return new AuthenticationError({ kind: "unexpected", ...meta });
    }
    if (error.kind === "invalid-request") {
      return new AuthenticationError({ kind: "invalid-configuration", ...meta });
    }

    const status = error.status;
    if (status === 429) {
      return new AuthenticationError({
        kind: "rate-limited",
        status: 429,
        code: error.code,
        ...meta,
      });
    }
    if (status !== undefined && status >= 500) {
      return new AuthenticationError({
        kind: "unavailable",
        status: 503,
        retryable: true,
        ...meta,
      });
    }

    if (operation === "login") {
      if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
        return new AuthenticationError({
          kind: "invalid-credentials",
          status: 401,
          requestId: error.requestId,
          cause: error,
        });
      }
    }

    if (operation === "refresh") {
      if (status === 400 || status === 401 || status === 403) {
        return new AuthenticationError({
          kind: "refresh-rejected",
          status: 401,
          code: error.code,
          ...meta,
        });
      }
    }

    if (operation === "session") {
      if (status === 401) {
        return new AuthenticationError({
          kind:
            error.code === "session_expired" || error.code === "token_expired"
              ? "session-expired"
              : "unauthenticated",
          status: 401,
          code: error.code,
          ...meta,
        });
      }
      if (status === 403) {
        return new AuthenticationError({
          kind: "unauthorized",
          status: 403,
          code: error.code,
          ...meta,
        });
      }
    }

    return new AuthenticationError({ kind: "unexpected", code: error.code, ...meta });
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  ) {
    return new AuthenticationError({ kind: "cancelled", cause: error });
  }

  return new AuthenticationError({ kind: "unexpected", cause: error });
}
