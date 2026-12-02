import "server-only";

import { unstable_rethrow } from "next/navigation";

import { readRequestId } from "../api/errors.ts";
import { type SafeError, toSafeError } from "./normalize.ts";
import { redact } from "./redaction.ts";

/** Incoming correlation header, also echoed on error responses. Matches the HTTP client default. */
export const REQUEST_ID_HEADER = "x-request-id";

export interface ErrorContext {
  /** Correlation id of the incoming request, when the caller has one. */
  readonly requestId?: string;
  /** Route or operation name for the log entry (never user input). */
  readonly operation?: string;
}

/** The validated correlation id of an incoming request, if it sent one. */
export function requestIdFrom(request: { readonly headers: Headers }): string | undefined {
  return readRequestId(request.headers, REQUEST_ID_HEADER);
}

/**
 * Logs a server-side failure with credentials, tokens, and sensitive keys redacted. Stack traces
 * stay in the server log; responses only ever carry `toSafeError` fields. P14 replaces the console
 * sink with structured logging.
 */
export function logServerError(error: unknown, context: ErrorContext = {}): void {
  const safe = toSafeError(error);
  console.error("[error]", {
    ...context,
    kind: safe.kind,
    status: safe.status,
    ...(safe.requestId === undefined ? {} : { upstreamRequestId: safe.requestId }),
    error: redact(error),
  });
}

/**
 * Converts a failure into an RFC 9457 Problem Details response that the HTTP client (`ApiError`)
 * parses back: generic title, status, safe code, request id, retryability, and field errors.
 * Unexpected failures (5xx) are logged. Rethrows Next.js `redirect()` and `notFound()` signals.
 */
export function errorResponse(error: unknown, context: ErrorContext = {}): Response {
  unstable_rethrow(error);
  const safe = toSafeError(error);
  if (safe.status >= 500) logServerError(error, context);
  const requestId = safe.requestId ?? context.requestId;

  const headers = new Headers({
    "content-type": "application/problem+json",
    "cache-control": "private, no-store, max-age=0",
  });
  if (requestId !== undefined) headers.set(REQUEST_ID_HEADER, requestId);
  if (safe.retryAfterMs !== undefined) {
    headers.set("retry-after", String(Math.max(1, Math.ceil(safe.retryAfterMs / 1000))));
  }

  return new Response(
    JSON.stringify({
      type: "about:blank",
      title: safe.message,
      status: safe.status,
      ...(safe.code === undefined ? {} : { code: safe.code }),
      ...(requestId === undefined ? {} : { requestId }),
      retryable: safe.retryable,
      ...(safe.fieldErrors.length === 0 ? {} : { errors: safe.fieldErrors }),
    }),
    { status: safe.status, headers },
  );
}

export type ActionResult<TData> =
  { readonly ok: true; readonly data: TData } | { readonly ok: false; readonly error: SafeError };

/**
 * Runs a Server Action body and returns a serializable result instead of throwing, so the form can
 * show field errors and offer a retry. `redirect()`, `notFound()`, `forbidden()`, and
 * `unauthorized()` keep working: their control-flow signals are rethrown, not converted.
 */
export async function runAction<TData>(
  operation: () => Promise<TData>,
  context: ErrorContext = {},
): Promise<ActionResult<TData>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    unstable_rethrow(error);
    const safe = toSafeError(error);
    if (safe.status >= 500) logServerError(error, context);
    return { ok: false, error: safe };
  }
}
