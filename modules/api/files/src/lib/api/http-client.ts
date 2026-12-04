// Environment-neutral HTTP client built on the native Fetch API.
//
// It runs unchanged in Server Components, Server Actions, Route Handlers, and the browser, and has
// no dependency on React, Next.js, authentication, or a state library. The server and browser entry
// points (`server.ts`, `client.ts`) only supply configuration.
//
// Life of one operation (`api.get(...)` and friends):
//   1. Validate and prepare the request (URL, headers, body, cache options, retry policy).
//   2. Start one deadline for the whole operation: attempts, retry delays, and body reading.
//   3. Per attempt: `beforeRequest` hooks -> `fetch` -> `afterResponse` hooks -> read the body
//      (errors: capped and normalized into `ApiError`; success: parse and optionally validate).
//   4. On a transient failure the retry policy may wait and run another attempt (opt-in).
//   5. `onError` hooks observe the final error. Timers and listeners are always cleaned up.
import type { z } from "zod";

import type { ErrorAdapter } from "./errors.ts";
import {
  ApiError,
  createHttpError,
  invalidRequest,
  isApiError,
  readRequestId,
  toResponseFieldErrors,
} from "./errors.ts";
import { readErrorBody, readResponseBody } from "./response.ts";
import type { RetryPolicy } from "./retry.ts";
import {
  isRetryableFailure,
  isRetryableRequest,
  nextRetryDelayMs,
  normalizeRetryConfig,
  parseRetryAfter,
  resolveRetryPolicy,
} from "./retry.ts";
import type { OperationScope } from "./timeout.ts";
import { abortable, createOperationScope, isAbortError, sleep } from "./timeout.ts";
import type {
  ApiResponse,
  BaseRequestOptions,
  BodylessRequestOptions,
  FetchLike,
  FetchPassthroughOptions,
  GenericRequestOptions,
  Hook,
  HookRequestContext,
  HttpClient,
  HttpClientOptions,
  HttpHooks,
  HttpMethod,
  JsonOptions,
  ModeOptions,
  NextFetchOptions,
  NonJsonParseMode,
  ParsedResponseMap,
  ParseMode,
  RequestOptions,
  ResponseSummary,
  RetryOptions,
  SchemaOptions,
} from "./types.ts";
import type { BaseUrl } from "./url.ts";
import { buildUrl, parseBaseUrl } from "./url.ts";

/** Default deadline for one operation. */
export const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const DEFAULT_REQUEST_ID_HEADER = "x-request-id";

const METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const PARSE_MODES: ReadonlySet<string> = new Set([
  "json",
  "text",
  "blob",
  "arrayBuffer",
  "raw",
  "none",
]);

interface ClientConfig {
  readonly baseUrl: string | (() => string | undefined);
  readonly parsedBaseUrl: BaseUrl | undefined;
  readonly headers: Headers;
  readonly timeoutMs: number | undefined;
  readonly retry: RetryOptions | false;
  readonly fetch: FetchLike | undefined;
  readonly hooks: Required<HttpHooks>;
  readonly errorAdapter: ErrorAdapter | undefined;
  readonly requestIdHeader: string;
  readonly passthrough: FetchPassthroughOptions;
}

interface PreparedRequest {
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers: Headers;
  readonly body: BodyInit | undefined;
  readonly parse: ParseMode;
  readonly schema: z.ZodType | undefined;
  readonly timeoutMs: number | undefined;
  readonly retry: RetryPolicy | undefined;
  readonly passthrough: FetchPassthroughOptions;
  readonly allowAuthenticatedCache: boolean;
}

type NextRequestInit = RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };

// ---------------------------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------------------------

function toHeaders(init: HeadersInit | undefined): Headers {
  try {
    return new Headers(init);
  } catch (cause) {
    throw invalidRequest("The headers are invalid.", cause);
  }
}

function resolveTimeout(
  value: number | false | undefined,
  fallback: number | undefined,
): number | undefined {
  if (value === undefined) return fallback;
  if (value === false) return undefined;
  if (!Number.isFinite(value) || value <= 0 || value > MAX_TIMEOUT_MS) {
    throw invalidRequest(`timeout must be a number between 1 and ${MAX_TIMEOUT_MS}, or false.`);
  }
  return value;
}

function validatePassthrough(options: FetchPassthroughOptions): void {
  const { cache, next } = options;
  if (next !== undefined) {
    const { revalidate, tags } = next;
    if (
      revalidate !== undefined &&
      revalidate !== false &&
      !(Number.isInteger(revalidate) && revalidate >= 0)
    ) {
      throw invalidRequest("next.revalidate must be false or a non-negative integer.");
    }
    if (tags !== undefined) {
      if (tags.length > 128) throw invalidRequest("next.tags may contain at most 128 tags.");
      if (tags.some((tag) => typeof tag !== "string" || tag.length === 0 || tag.length > 256)) {
        throw invalidRequest("next.tags must be non-empty strings of at most 256 characters.");
      }
    }
    if (cache === "no-store" && typeof revalidate === "number" && revalidate > 0) {
      throw invalidRequest('cache: "no-store" conflicts with a positive next.revalidate.');
    }
    if (cache === "force-cache" && revalidate === 0) {
      throw invalidRequest('cache: "force-cache" conflicts with next.revalidate: 0.');
    }
  }
}

function snapshotNext(next: NextFetchOptions | undefined): NextFetchOptions | undefined {
  if (next === undefined) return undefined;
  return Object.freeze({
    ...(next.revalidate === undefined ? {} : { revalidate: next.revalidate }),
    ...(next.tags === undefined ? {} : { tags: Object.freeze([...next.tags]) }),
  });
}

/** Copies and validates every option, so later mutation of the caller's objects has no effect. */
function createConfig(options: HttpClientOptions): ClientConfig {
  const passthrough: FetchPassthroughOptions = Object.freeze({
    cache: options.cache,
    credentials: options.credentials,
    mode: options.mode,
    redirect: options.redirect,
    referrerPolicy: options.referrerPolicy,
    integrity: options.integrity,
    keepalive: options.keepalive,
    next: snapshotNext(options.next),
  });
  validatePassthrough(passthrough);

  const retry = normalizeRetryConfig(options.retry);
  resolveRetryPolicy(retry, undefined); // fail fast on an invalid client-level policy

  const requestIdHeader = options.requestIdHeader ?? DEFAULT_REQUEST_ID_HEADER;
  toHeaders({ [requestIdHeader]: "x" });

  return Object.freeze({
    baseUrl: options.baseUrl,
    parsedBaseUrl: typeof options.baseUrl === "string" ? parseBaseUrl(options.baseUrl) : undefined,
    headers: toHeaders(options.headers),
    timeoutMs: resolveTimeout(options.timeout, DEFAULT_TIMEOUT_MS),
    retry,
    fetch: options.fetch,
    hooks: Object.freeze({
      beforeRequest: Object.freeze([...(options.hooks?.beforeRequest ?? [])]),
      afterResponse: Object.freeze([...(options.hooks?.afterResponse ?? [])]),
      beforeRetry: Object.freeze([...(options.hooks?.beforeRetry ?? [])]),
      onError: Object.freeze([...(options.hooks?.onError ?? [])]),
    }),
    errorAdapter: options.errorAdapter,
    requestIdHeader,
    passthrough,
  });
}

// ---------------------------------------------------------------------------------------------
// Request preparation
// ---------------------------------------------------------------------------------------------

function resolveBaseUrl(config: ClientConfig): BaseUrl {
  if (config.parsedBaseUrl !== undefined) return config.parsedBaseUrl;
  let value: string | undefined;
  try {
    value = typeof config.baseUrl === "function" ? config.baseUrl() : config.baseUrl;
  } catch (cause) {
    if (isApiError(cause)) throw cause;
    throw invalidRequest("The API base URL could not be resolved.", cause);
  }
  if (value === undefined || value === "") {
    throw invalidRequest("No API base URL is configured for this client.");
  }
  return parseBaseUrl(value);
}

function isFormData(value: unknown): boolean {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function prepareRequest(
  config: ClientConfig,
  method: HttpMethod,
  endpoint: string,
  options: RequestOptions,
): PreparedRequest {
  if (!METHODS.has(method)) throw invalidRequest("The HTTP method is not supported.");
  const parse: ParseMode = options.parse ?? "json";
  if (!PARSE_MODES.has(parse)) throw invalidRequest("The parse mode is not supported.");
  if (options.schema !== undefined) {
    if (typeof options.schema.safeParseAsync !== "function") {
      throw invalidRequest("schema must be a Zod schema.");
    }
    if (parse !== "json") throw invalidRequest('A schema can only be used with parse: "json".');
  }

  const url = buildUrl(resolveBaseUrl(config), endpoint, options.query);

  // Body: `json` is serialized by the client, `body` is sent as is.
  const hasJson = options.json !== undefined;
  const hasBody = options.body !== undefined;
  if (hasJson && hasBody) throw invalidRequest("Use either json or body, not both.");
  if ((hasJson || hasBody) && (method === "GET" || method === "HEAD")) {
    throw invalidRequest(`${method} requests cannot have a body.`);
  }
  let body: BodyInit | undefined;
  if (hasJson) {
    try {
      body = JSON.stringify(options.json);
    } catch (cause) {
      throw invalidRequest("The json value cannot be serialized.", cause);
    }
    if (body === undefined) throw invalidRequest("The json value cannot be serialized.");
  } else if (hasBody) {
    if (typeof ReadableStream !== "undefined" && options.body instanceof ReadableStream) {
      throw invalidRequest("Streaming request bodies are not supported.");
    }
    body = options.body;
  }

  // Header precedence, lowest to highest: automatic headers, client defaults, request headers.
  const headers = new Headers();
  if (parse === "json") headers.set("accept", "application/json");
  if (hasJson) headers.set("content-type", "application/json");
  config.headers.forEach((value, name) => headers.set(name, value));
  toHeaders(options.headers).forEach((value, name) => headers.set(name, value));
  // fetch must generate the multipart boundary itself.
  if (isFormData(body)) headers.delete("content-type");

  const passthrough: FetchPassthroughOptions = {
    cache: options.cache ?? config.passthrough.cache,
    credentials: options.credentials ?? config.passthrough.credentials,
    mode: options.mode ?? config.passthrough.mode,
    redirect: options.redirect ?? config.passthrough.redirect,
    referrerPolicy: options.referrerPolicy ?? config.passthrough.referrerPolicy,
    integrity: options.integrity ?? config.passthrough.integrity,
    keepalive: options.keepalive ?? config.passthrough.keepalive,
    next: snapshotNext(options.next) ?? config.passthrough.next,
  };
  validatePassthrough(passthrough);

  return {
    method,
    url,
    headers,
    body,
    parse,
    schema: options.schema,
    timeoutMs: resolveTimeout(options.timeout, config.timeoutMs),
    retry: resolveRetryPolicy(config.retry, options.retry),
    passthrough,
    allowAuthenticatedCache: options.allowAuthenticatedCache === true,
  };
}

function buildInit(request: PreparedRequest, headers: Headers, signal: AbortSignal): RequestInit {
  const { cache, credentials, mode, redirect, referrerPolicy, integrity, keepalive, next } =
    request.passthrough;
  const init: NextRequestInit = { method: request.method, headers, signal };
  if (request.body !== undefined) init.body = request.body;
  if (cache !== undefined) init.cache = cache;
  if (credentials !== undefined) init.credentials = credentials;
  if (mode !== undefined) init.mode = mode;
  if (redirect !== undefined) init.redirect = redirect;
  if (referrerPolicy !== undefined) init.referrerPolicy = referrerPolicy;
  if (integrity !== undefined) init.integrity = integrity;
  if (keepalive !== undefined) init.keepalive = keepalive;
  if (next !== undefined) {
    init.next = {
      ...(next.revalidate === undefined ? {} : { revalidate: next.revalidate }),
      ...(next.tags === undefined ? {} : { tags: [...next.tags] }),
    };
  }
  return init;
}

/** Cached responses are shared: refuse to cache requests that carry credentials unless opted in. */
function guardAuthenticatedCache(request: PreparedRequest, headers: Headers): void {
  if (request.allowAuthenticatedCache) return;
  const { cache, next } = request.passthrough;
  const cachingRequested =
    cache === "force-cache" || (typeof next?.revalidate === "number" && next.revalidate > 0);
  if (
    cachingRequested &&
    (headers.has("authorization") || headers.has("cookie") || headers.has("proxy-authorization"))
  ) {
    throw invalidRequest(
      "Requests with Authorization or Cookie headers must not be cached. Remove the cache options or set allowAuthenticatedCache for responses that are identical for every user.",
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------------------------

/** Maps an abort, a fetch failure, or a body read failure to the matching `ApiError`. */
function classifyFailure(cause: unknown, scope: OperationScope): ApiError {
  if (isApiError(cause)) return cause;
  if (scope.abortCause === "timeout") return new ApiError({ kind: "timeout", cause });
  if (scope.abortCause === "cancelled" || isAbortError(cause)) {
    return new ApiError({ kind: "cancelled", cause });
  }
  return new ApiError({ kind: "network", cause });
}

function abortedError(scope: OperationScope): ApiError {
  return new ApiError({
    kind: scope.abortCause === "timeout" ? "timeout" : "cancelled",
    cause: scope.signal.reason,
  });
}

async function runHooks<TContext>(
  hooks: readonly Hook<TContext>[],
  context: TContext,
): Promise<void> {
  for (const hook of hooks) await hook(context);
}

function summarize(response: Response): ResponseSummary {
  return {
    status: response.status,
    statusText: response.statusText,
    ok: response.ok,
    url: response.url,
    headers: new Headers(response.headers),
  };
}

/**
 * Creates an HTTP client. The configuration is copied and frozen; every request builds its own
 * headers, deadline, and hook contexts, so concurrent requests cannot affect each other.
 *
 * Throws an `ApiError` (`invalid-request`) synchronously when the client configuration is invalid.
 * Request-level problems reject the returned promise instead.
 */
export function createHttpClient(options: HttpClientOptions): HttpClient {
  const config = createConfig(options);

  const fetchImpl: FetchLike = (input, init) =>
    config.fetch === undefined ? globalThis.fetch(input, init) : config.fetch(input, init);

  async function attempt(
    request: PreparedRequest,
    scope: OperationScope,
    attemptNumber: number,
  ): Promise<ApiResponse<unknown>> {
    const context: HookRequestContext = {
      method: request.method,
      url: request.url,
      attempt: attemptNumber,
      signal: scope.signal,
    };
    if (scope.abortCause !== undefined) throw abortedError(scope);

    const headers = new Headers(request.headers);
    await runHooks(config.hooks.beforeRequest, { ...context, headers });
    guardAuthenticatedCache(request, headers);
    if (scope.abortCause !== undefined) throw abortedError(scope);

    let response: Response;
    try {
      response = await abortable(
        fetchImpl(request.url, buildInit(request, headers, scope.signal)),
        scope.signal,
      );
    } catch (cause) {
      throw classifyFailure(cause, scope);
    }

    await runHooks(config.hooks.afterResponse, { ...context, response: summarize(response) });

    if (!response.ok) {
      let body: unknown;
      try {
        body = await readErrorBody(response, request.method);
      } catch (cause) {
        if (scope.abortCause !== undefined || isAbortError(cause)) {
          throw classifyFailure(cause, scope);
        }
        body = undefined; // a broken error body must not hide the HTTP error
      }
      throw createHttpError({
        status: response.status,
        headers: response.headers,
        body,
        requestIdHeader: config.requestIdHeader,
        retryAfterMs: parseRetryAfter(response.headers.get("retry-after")),
        adapter: config.errorAdapter,
      });
    }

    const requestId = readRequestId(response.headers, config.requestIdHeader);
    let data: unknown;
    try {
      data = await readResponseBody(response, request.parse, request.method);
    } catch (cause) {
      throw classifyFailure(cause, scope);
    }

    if (request.schema !== undefined) {
      const result = await request.schema.safeParseAsync(data);
      if (!result.success) {
        throw new ApiError({
          kind: "response-validation",
          status: response.status,
          requestId,
          fieldErrors: toResponseFieldErrors(result.error.issues),
          cause: result.error,
        });
      }
      data = result.data;
    }

    return {
      data,
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
      url: response.url === "" ? request.url : response.url,
      requestId,
      attempts: attemptNumber,
    };
  }

  async function execute(
    method: HttpMethod,
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<unknown>> {
    const request = prepareRequest(config, method, endpoint, options);
    const scope = createOperationScope({ timeoutMs: request.timeoutMs, signal: options.signal });
    let attemptNumber = 1;
    let keepScope = false;

    try {
      for (;;) {
        try {
          const result = await attempt(request, scope, attemptNumber);
          if (request.parse === "raw") {
            // The caller reads the body: the deadline ends here, cancellation keeps working.
            scope.stopTimer();
            keepScope = true;
          }
          return result;
        } catch (error) {
          if (!isApiError(error)) throw error; // hook and adapter errors propagate unchanged
          const policy = request.retry;
          const delayMs =
            policy !== undefined &&
            attemptNumber <= policy.maxRetries &&
            isRetryableRequest(policy, request.method, request.headers) &&
            isRetryableFailure(policy, error)
              ? nextRetryDelayMs({
                  policy,
                  retryNumber: attemptNumber,
                  retryAfterMs: error.retryAfterMs,
                  remainingMs: scope.remainingMs,
                })
              : undefined;
          if (delayMs === undefined) throw error;

          await runHooks(config.hooks.beforeRetry, {
            method: request.method,
            url: request.url,
            attempt: attemptNumber,
            signal: scope.signal,
            nextAttempt: attemptNumber + 1,
            delayMs,
            error,
          });
          try {
            await sleep(delayMs, scope.signal);
          } catch (cause) {
            throw classifyFailure(cause, scope);
          }
          attemptNumber += 1;
        }
      }
    } catch (error) {
      if (isApiError(error)) {
        await runHooks(config.hooks.onError, {
          method: request.method,
          url: request.url,
          attempt: attemptNumber,
          signal: scope.signal,
          error,
        });
      }
      throw error;
    } finally {
      if (!keepScope) scope.dispose();
    }
  }

  async function data(
    method: HttpMethod,
    endpoint: string,
    options: RequestOptions | undefined,
  ): Promise<unknown> {
    return (await execute(method, endpoint, options)).data;
  }

  // Overloads: a schema infers the result type, a non-JSON parse mode selects its result type,
  // otherwise the caller-declared generic is trusted (it is not validated at runtime).

  function request<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<GenericRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function request<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<GenericRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function request<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<GenericRequestOptions>,
  ): Promise<TData>;
  function request(
    endpoint: string,
    options?: RequestOptions & { method?: HttpMethod },
  ): Promise<unknown> {
    return data(options?.method ?? "GET", endpoint, options);
  }

  function requestWithMeta<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<GenericRequestOptions, TSchema>,
  ): Promise<ApiResponse<z.output<TSchema>>>;
  function requestWithMeta<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<GenericRequestOptions, TMode>,
  ): Promise<ApiResponse<ParsedResponseMap[TMode]>>;
  function requestWithMeta<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<GenericRequestOptions>,
  ): Promise<ApiResponse<TData>>;
  function requestWithMeta(
    endpoint: string,
    options?: RequestOptions & { method?: HttpMethod },
  ): Promise<ApiResponse<unknown>> {
    return execute(options?.method ?? "GET", endpoint, options);
  }

  function get<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BodylessRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function get<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BodylessRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function get<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BodylessRequestOptions>,
  ): Promise<TData>;
  function get(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("GET", endpoint, options);
  }

  function head<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BodylessRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function head<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BodylessRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function head<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BodylessRequestOptions>,
  ): Promise<TData>;
  function head(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("HEAD", endpoint, options);
  }

  function post<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BaseRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function post<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BaseRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function post<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BaseRequestOptions>,
  ): Promise<TData>;
  function post(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("POST", endpoint, options);
  }

  function put<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BaseRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function put<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BaseRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function put<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BaseRequestOptions>,
  ): Promise<TData>;
  function put(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("PUT", endpoint, options);
  }

  function patch<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BaseRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function patch<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BaseRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function patch<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BaseRequestOptions>,
  ): Promise<TData>;
  function patch(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("PATCH", endpoint, options);
  }

  function remove<TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<BaseRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function remove<TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<BaseRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function remove<TData = unknown>(
    endpoint: string,
    options?: JsonOptions<BaseRequestOptions>,
  ): Promise<TData>;
  function remove(endpoint: string, options?: RequestOptions): Promise<unknown> {
    return data("DELETE", endpoint, options);
  }

  return Object.freeze({
    request,
    requestWithMeta,
    get,
    head,
    post,
    put,
    patch,
    delete: remove,
  });
}
