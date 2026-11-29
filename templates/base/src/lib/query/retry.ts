// Retry policy for TanStack Query queries. Pure functions over `ApiError`; no React or Query imports.
//
// Queries retry only explicitly classified transient failures: a network error, or an HTTP status
// the API layer marks retryable (408, 429, 502, 503, 504). Everything else fails immediately:
// cancellations, timeouts (they already consumed the whole deadline), response validation and
// parse errors, invalid requests, 401, 403, and ordinary 4xx responses. A `Retry-After` longer than
// `maxDelayMs` disables the retry instead of making the user wait.
//
// Query owns retries. Do not also enable `retry` on the HTTP client used by a query function: the
// two layers would multiply (the HTTP client's retries are off by default).
import { isApiError } from "../api/errors.ts";

export interface QueryRetryOptions {
  /** Retries after the first attempt. Default `1`. */
  readonly maxRetries?: number;
  /** Delay before the first retry in milliseconds. Doubles per retry. Default `1000`. */
  readonly baseDelayMs?: number;
  /** Upper bound for one delay, including `Retry-After`. Default `5000`. */
  readonly maxDelayMs?: number;
}

export interface QueryRetryPolicy {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

export const DEFAULT_QUERY_RETRY_POLICY: QueryRetryPolicy = Object.freeze({
  maxRetries: 1,
  baseDelayMs: 1000,
  maxDelayMs: 5000,
});

function nonNegativeInteger(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`Query retry option "${name}" must be a non-negative integer.`);
  }
  return value;
}

export function resolveQueryRetryPolicy(options: QueryRetryOptions = {}): QueryRetryPolicy {
  return Object.freeze({
    maxRetries: nonNegativeInteger(
      "maxRetries",
      options.maxRetries ?? DEFAULT_QUERY_RETRY_POLICY.maxRetries,
    ),
    baseDelayMs: nonNegativeInteger(
      "baseDelayMs",
      options.baseDelayMs ?? DEFAULT_QUERY_RETRY_POLICY.baseDelayMs,
    ),
    maxDelayMs: nonNegativeInteger(
      "maxDelayMs",
      options.maxDelayMs ?? DEFAULT_QUERY_RETRY_POLICY.maxDelayMs,
    ),
  });
}

/** Whether a later attempt may succeed, according to the API layer's classification. */
export function isTransientQueryFailure(error: unknown): boolean {
  if (!isApiError(error)) return false;
  if (error.kind === "network") return true;
  return error.kind === "http" && error.retryable && error.status !== 401 && error.status !== 403;
}

/** `retry` callback for TanStack Query. `failureCount` is the number of failures so far (0-based). */
export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
  policy: QueryRetryPolicy = DEFAULT_QUERY_RETRY_POLICY,
): boolean {
  if (failureCount >= policy.maxRetries) return false;
  if (!isTransientQueryFailure(error)) return false;
  const retryAfterMs = isApiError(error) ? error.retryAfterMs : undefined;
  return retryAfterMs === undefined || retryAfterMs <= policy.maxDelayMs;
}

/** `retryDelay` callback for TanStack Query: `Retry-After` when given, otherwise exponential. */
export function getQueryRetryDelayMs(
  failureCount: number,
  error: unknown,
  policy: QueryRetryPolicy = DEFAULT_QUERY_RETRY_POLICY,
): number {
  const retryAfterMs = isApiError(error) ? error.retryAfterMs : undefined;
  const delay = retryAfterMs ?? policy.baseDelayMs * 2 ** failureCount;
  return Math.min(policy.maxDelayMs, delay);
}
