// Public types of the HTTP client. Type-only: this module has no runtime code.
//
// A generic response type (`api.get<User>(...)`) is a compile-time promise by the caller. It does
// not validate anything at runtime. Pass a Zod `schema` to validate the parsed response and infer
// the result type from it.
import type { z } from "zod";

import type { ApiError, ErrorAdapter } from "./errors.ts";

export type HttpMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";

export type QueryPrimitive = string | number | boolean | null | undefined;

/** Query parameters. Arrays are serialized as repeated keys; `null` and `undefined` are omitted. */
export type QueryParams = Readonly<Record<string, QueryPrimitive | readonly QueryPrimitive[]>>;

/**
 * Raw request bodies the client sends unchanged. Streams are excluded on purpose: they cannot be
 * replayed for a retry and are not supported consistently by browsers.
 */
export type RawBody = Exclude<BodyInit, ReadableStream>;

/** How a successful response body is consumed. */
export type ParseMode = "json" | "text" | "blob" | "arrayBuffer" | "raw" | "none";

export type NonJsonParseMode = Exclude<ParseMode, "json">;

/** Result type of each non-JSON parse mode. */
export interface ParsedResponseMap {
  text: string;
  blob: Blob;
  arrayBuffer: ArrayBuffer;
  /** The untouched `Response`. The caller owns the body and the deadline no longer applies to it. */
  raw: Response;
  none: void;
}

/** Next.js `fetch` options. Forwarded unchanged to `fetch` (ignored by browsers). */
export interface NextFetchOptions {
  readonly revalidate?: number | false;
  readonly tags?: readonly string[];
}

/** Native `fetch` options that are forwarded unchanged. */
export interface FetchPassthroughOptions {
  readonly cache?: RequestCache;
  readonly credentials?: RequestCredentials;
  readonly mode?: RequestMode;
  readonly redirect?: RequestRedirect;
  readonly referrerPolicy?: ReferrerPolicy;
  readonly integrity?: string;
  readonly keepalive?: boolean;
  readonly next?: NextFetchOptions;
}

export interface RetryOptions {
  /** Maximum number of retries after the first attempt. Default `2`, at most `10`. */
  readonly maxRetries?: number;
  /** Delay before the first retry in milliseconds. Default `500`. */
  readonly initialDelayMs?: number;
  /** Upper bound for a single delay, including `Retry-After`. Default `5000`. */
  readonly maxDelayMs?: number;
  /** Multiplier applied per retry. Default `2`. */
  readonly backoffFactor?: number;
  /** Randomize delays (equal jitter). Default `true`. */
  readonly jitter?: boolean;
  /**
   * Methods that may be retried. Default `["GET", "HEAD"]`. `POST` and `PATCH` are retried only
   * when the request carries an `Idempotency-Key` header.
   */
  readonly methods?: readonly HttpMethod[];
  /** Retryable statuses. Default `[408, 429, 502, 503, 504]`. */
  readonly statuses?: readonly number[];
}

export interface RequestOptions extends FetchPassthroughOptions {
  /** Query parameters appended to the endpoint's own query string (conflicting keys are rejected). */
  readonly query?: QueryParams;
  /** Merged over the client's default headers (case-insensitive). */
  readonly headers?: HeadersInit;
  /** Serialized with `JSON.stringify`; sets `Content-Type: application/json`. Exclusive with `body`. */
  readonly json?: unknown;
  /** Sent as is (`FormData`, `URLSearchParams`, `Blob`, `string`, ...). Exclusive with `json`. */
  readonly body?: RawBody;
  /** Cancels the operation. A signal that is already aborted rejects before anything is sent. */
  readonly signal?: AbortSignal;
  /** Deadline for the whole operation in milliseconds, or `false` to disable. */
  readonly timeout?: number | false;
  /** `false` disables retries for this request; `true` or options enable them. */
  readonly retry?: boolean | RetryOptions;
  /** Response consumption mode. Default `"json"`. */
  readonly parse?: ParseMode;
  /** Validates the parsed JSON. The result type is the schema's output type. */
  readonly schema?: z.ZodType;
  /** Allow cache options on requests that carry `Authorization` or `Cookie` headers. */
  readonly allowAuthenticatedCache?: boolean;
}

/** Options shared by every verb method (`parse` and `schema` are typed per overload). */
export type BaseRequestOptions = Omit<RequestOptions, "parse" | "schema">;
/** `GET` and `HEAD` requests cannot have a body. */
export type BodylessRequestOptions = Omit<BaseRequestOptions, "json" | "body">;
export type GenericRequestOptions = BaseRequestOptions & { readonly method?: HttpMethod };

export type SchemaOptions<TOptions, TSchema extends z.ZodType> = TOptions & {
  readonly schema: TSchema;
  readonly parse?: "json";
};
export type ModeOptions<TOptions, TMode extends NonJsonParseMode> = TOptions & {
  readonly parse: TMode;
  readonly schema?: undefined;
};
export type JsonOptions<TOptions> = TOptions & {
  readonly parse?: "json";
  readonly schema?: undefined;
};

/** Response data plus the metadata of the final attempt. */
export interface ApiResponse<TData> {
  readonly data: TData;
  readonly status: number;
  readonly statusText: string;
  /** The response headers (not copied). */
  readonly headers: Headers;
  readonly url: string;
  readonly requestId: string | undefined;
  /** Number of attempts that were made (1 without retries). */
  readonly attempts: number;
}

export interface RequestFunction<TOptions> {
  <TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<TOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  <TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<TOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  <TData = unknown>(endpoint: string, options?: JsonOptions<TOptions>): Promise<TData>;
}

export interface RequestWithMetaFunction {
  <TSchema extends z.ZodType>(
    endpoint: string,
    options: SchemaOptions<GenericRequestOptions, TSchema>,
  ): Promise<ApiResponse<z.output<TSchema>>>;
  <TMode extends NonJsonParseMode>(
    endpoint: string,
    options: ModeOptions<GenericRequestOptions, TMode>,
  ): Promise<ApiResponse<ParsedResponseMap[TMode]>>;
  <TData = unknown>(
    endpoint: string,
    options?: JsonOptions<GenericRequestOptions>,
  ): Promise<ApiResponse<TData>>;
}

export interface HttpClient {
  /** Generic entry point: `options.method` defaults to `GET`. */
  readonly request: RequestFunction<GenericRequestOptions>;
  /** Like `request`, but resolves with `ApiResponse` (status, headers, request id, attempts). */
  readonly requestWithMeta: RequestWithMetaFunction;
  readonly get: RequestFunction<BodylessRequestOptions>;
  readonly head: RequestFunction<BodylessRequestOptions>;
  readonly post: RequestFunction<BaseRequestOptions>;
  readonly put: RequestFunction<BaseRequestOptions>;
  readonly patch: RequestFunction<BaseRequestOptions>;
  readonly delete: RequestFunction<BaseRequestOptions>;
}

// ---------------------------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------------------------

export interface HookRequestContext {
  readonly method: HttpMethod;
  /** The full request URL, including the query string. Do not log it blindly. */
  readonly url: string;
  /** 1-based attempt number. */
  readonly attempt: number;
  /** Aborts when the deadline passes or the caller cancels. Pass it to any async work you start. */
  readonly signal: AbortSignal;
}

export interface BeforeRequestContext extends HookRequestContext {
  /** The headers of this attempt only. Mutations apply to this attempt and never leak elsewhere. */
  readonly headers: Headers;
}

/** Response metadata. The body is not accessible, so hooks cannot consume it. */
export interface ResponseSummary {
  readonly status: number;
  readonly statusText: string;
  readonly ok: boolean;
  readonly url: string;
  /** A copy of the response headers. */
  readonly headers: Headers;
}

export interface AfterResponseContext extends HookRequestContext {
  readonly response: ResponseSummary;
}

export interface RetryContext extends HookRequestContext {
  /** The attempt that failed and will be retried. */
  readonly nextAttempt: number;
  readonly delayMs: number;
  readonly error: ApiError;
}

export interface ErrorContext extends HookRequestContext {
  readonly error: ApiError;
}

export type Hook<TContext> = (context: TContext) => void | Promise<void>;

/**
 * Extension points for authentication and observability. Hooks of a client run in array order,
 * are awaited one by one, and receive per-attempt contexts. A hook that throws aborts the
 * operation and its error propagates unchanged.
 */
export interface HttpHooks {
  /** Per attempt, before `fetch`. May set headers (for example for authentication). */
  readonly beforeRequest?: readonly Hook<BeforeRequestContext>[];
  /** Per attempt, after the response headers arrive and before the body is read. */
  readonly afterResponse?: readonly Hook<AfterResponseContext>[];
  /** Per retry, before the delay. Observation only. */
  readonly beforeRetry?: readonly Hook<RetryContext>[];
  /** Once per failed operation, after the final `ApiError` was built. Observation only. */
  readonly onError?: readonly Hook<ErrorContext>[];
}

// ---------------------------------------------------------------------------------------------
// Client configuration
// ---------------------------------------------------------------------------------------------

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions extends FetchPassthroughOptions {
  /**
   * Absolute `http(s)` URL, optionally with a path prefix (`https://api.example.com/v1`). A function
   * is resolved on every request, so configuration can be validated when the client is first used.
   */
  readonly baseUrl: string | (() => string | undefined);
  /** Default headers. Per-request headers override them. */
  readonly headers?: HeadersInit;
  /** Default operation deadline in milliseconds. Default `15000`; `false` disables. */
  readonly timeout?: number | false;
  /** Default retry policy. Retries are disabled unless this is set. */
  readonly retry?: boolean | RetryOptions;
  /** Defaults to the global `fetch`, resolved on every call. Inject a fake in tests. */
  readonly fetch?: FetchLike;
  readonly hooks?: HttpHooks;
  /** Maps backend-specific error bodies to `ErrorDetails`. */
  readonly errorAdapter?: ErrorAdapter;
  /** Response header carrying the request identifier. Default `x-request-id`. */
  readonly requestIdHeader?: string;
}
