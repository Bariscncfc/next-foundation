// Optional, bounded retry policy.
//
// Retries are off unless configured. A request is retried only when all of these hold:
//   - the method is allowed by the policy (default `GET` and `HEAD`; `POST` and `PATCH` only with an
//     `Idempotency-Key` header), request bodies are always replayable (streams are unsupported);
//   - the failure is transient: a network error, or a response status listed in `statuses`;
//   - attempts remain, and the delay fits within the operation deadline.
// Timeouts, cancellations, parse errors, response validation errors, invalid requests, and
// authentication or authorization failures (401, 403) are never retried.
import type { ApiError } from "./errors.ts";
import { invalidRequest } from "./errors.ts";
import type { HttpMethod, RetryOptions } from "./types.ts";

export interface RetryPolicy {
  readonly maxRetries: number;
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
  readonly backoffFactor: number;
  readonly jitter: boolean;
  readonly methods: ReadonlySet<HttpMethod>;
  readonly statuses: ReadonlySet<number>;
}

export const DEFAULT_RETRY_OPTIONS = {
  maxRetries: 2,
  initialDelayMs: 500,
  maxDelayMs: 5000,
  backoffFactor: 2,
  jitter: true,
  methods: ["GET", "HEAD"],
  statuses: [408, 429, 502, 503, 504],
} as const satisfies Required<RetryOptions>;

const HTTP_METHODS: ReadonlySet<string> = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);
/** Methods that are idempotent by definition (RFC 9110), so repeating them is safe to opt in to. */
const IDEMPOTENT_METHODS: ReadonlySet<HttpMethod> = new Set(["GET", "HEAD", "PUT", "DELETE"]);

export type RetryConfig = boolean | RetryOptions | undefined;

/** Normalizes `true`, `false`, and options into an options object or `false` (disabled). */
export function normalizeRetryConfig(config: RetryConfig): RetryOptions | false {
  if (config === undefined || config === false) return false;
  return config === true ? {} : { ...config };
}

/**
 * Resolves the effective policy of one request. A per-request `false` disables retries, `true`
 * enables the client's policy (or the defaults), options are layered over the client's options.
 */
export function resolveRetryPolicy(
  client: RetryOptions | false,
  request: RetryConfig,
): RetryPolicy | undefined {
  let effective: RetryOptions | false;
  if (request === undefined) effective = client;
  else if (request === false) effective = false;
  else if (request === true) effective = client === false ? {} : client;
  else effective = { ...(client === false ? {} : client), ...request };
  return effective === false ? undefined : toPolicy(effective);
}

function integerInRange(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw invalidRequest(`retry.${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function numberInRange(name: string, value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw invalidRequest(`retry.${name} must be a number between ${min} and ${max}.`);
  }
  return value;
}

function toPolicy(options: RetryOptions): RetryPolicy {
  const methods = options.methods ?? DEFAULT_RETRY_OPTIONS.methods;
  const statuses = options.statuses ?? DEFAULT_RETRY_OPTIONS.statuses;
  for (const method of methods) {
    if (!HTTP_METHODS.has(method))
      throw invalidRequest("retry.methods contains an unknown method.");
  }
  for (const status of statuses) integerInRange("statuses", status, 100, 599);

  const initialDelayMs = numberInRange(
    "initialDelayMs",
    options.initialDelayMs ?? DEFAULT_RETRY_OPTIONS.initialDelayMs,
    0,
    60_000,
  );
  const maxDelayMs = numberInRange(
    "maxDelayMs",
    options.maxDelayMs ?? DEFAULT_RETRY_OPTIONS.maxDelayMs,
    0,
    300_000,
  );
  return Object.freeze({
    maxRetries: integerInRange(
      "maxRetries",
      options.maxRetries ?? DEFAULT_RETRY_OPTIONS.maxRetries,
      0,
      10,
    ),
    initialDelayMs,
    maxDelayMs,
    backoffFactor: numberInRange(
      "backoffFactor",
      options.backoffFactor ?? DEFAULT_RETRY_OPTIONS.backoffFactor,
      1,
      10,
    ),
    jitter: options.jitter ?? DEFAULT_RETRY_OPTIONS.jitter,
    methods: new Set(methods),
    statuses: new Set(statuses),
  });
}

/** Whether the policy allows retrying this request at all (before looking at the failure). */
export function isRetryableRequest(
  policy: RetryPolicy,
  method: HttpMethod,
  headers: Headers,
): boolean {
  if (!policy.methods.has(method)) return false;
  return IDEMPOTENT_METHODS.has(method) || headers.has("idempotency-key");
}

/** Whether the failure is transient according to the policy. */
export function isRetryableFailure(policy: RetryPolicy, error: ApiError): boolean {
  if (error.kind === "network") return true;
  return error.kind === "http" && error.status !== undefined && policy.statuses.has(error.status);
}

/** Parses `Retry-After` (delay seconds or an HTTP-date) into milliseconds from `now`. */
export function parseRetryAfter(
  value: string | null,
  now: number = Date.now(),
): number | undefined {
  const trimmed = value?.trim();
  if (trimmed === undefined || trimmed === "") return undefined;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  // HTTP-dates start with a day name; this keeps `Date.parse` from accepting numbers like "-5".
  if (!/^[A-Za-z]{3}/.test(trimmed)) return undefined;
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

/**
 * Exponential backoff for the n-th retry (1-based), capped at `maxDelayMs`. With jitter the delay
 * is uniformly random between half and the full capped value ("equal jitter"), so retries never
 * fire immediately and clients do not synchronize.
 */
export function computeBackoffMs(
  retryNumber: number,
  policy: RetryPolicy,
  random: () => number = Math.random,
): number {
  const exponential = policy.initialDelayMs * policy.backoffFactor ** (retryNumber - 1);
  const capped = Math.min(policy.maxDelayMs, exponential);
  return Math.round(policy.jitter ? capped / 2 + (random() * capped) / 2 : capped);
}

export interface RetryDelayInput {
  readonly policy: RetryPolicy;
  /** 1-based number of the retry about to happen. */
  readonly retryNumber: number;
  readonly retryAfterMs: number | undefined;
  /** Time left until the operation deadline, if there is one. */
  readonly remainingMs: number | undefined;
}

/**
 * The delay before the next retry, or `undefined` when no retry should happen: the server asked
 * for a wait longer than `maxDelayMs`, or the delay does not fit inside the operation deadline.
 */
export function nextRetryDelayMs(input: RetryDelayInput): number | undefined {
  const { policy, retryAfterMs, remainingMs } = input;
  if (retryAfterMs !== undefined && retryAfterMs > policy.maxDelayMs) return undefined;
  const delay = retryAfterMs ?? computeBackoffMs(input.retryNumber, policy);
  if (remainingMs !== undefined && delay >= remainingMs) return undefined;
  return delay;
}
