import "server-only";

import { cookies } from "next/headers";
import type { z } from "zod";

import { serverEnv } from "@/config/env.server";
import { monitoringConfig } from "@/config/monitoring";
import { invalidRequest, isHttpError } from "@/lib/api/errors";
import { createHttpClient } from "@/lib/api/http-client";
import type {
  ApiResponse,
  BaseRequestOptions,
  BodylessRequestOptions,
  FetchLike,
  GenericRequestOptions,
  HttpClient,
  HttpMethod,
  JsonOptions,
  ModeOptions,
  NonJsonParseMode,
  ParsedResponseMap,
  RequestOptions,
  SchemaOptions,
} from "@/lib/api/types";
import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { serverLogger } from "@/lib/monitoring/logger.server";

import type { RestCredentialTransport } from "../adapters/rest-adapter";
import { isAuthenticationError } from "../errors";
import type { Session } from "../types";
import type { AuthService } from "./session";
import { getDefaultAuthService } from "./session";

export interface AuthenticatedRequestExtras {
  /**
   * Permits one post-refresh replay for unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`).
   * Default `false` for mutations (`GET` and `HEAD` allow at most one replay after refresh).
   * For `POST` and `PATCH`, an `Idempotency-Key` header is ALSO required even when set to `true`.
   */
  readonly allowAuthReplay?: boolean;
}

export interface AuthenticatedApiClientOptions {
  readonly baseUrl: string | (() => string | undefined);
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
  readonly credentialTransport?: RestCredentialTransport;
  /** Resolves the current request's private server session. Never store tokens on the client instance. */
  readonly getSession: (signal?: AbortSignal) => Promise<Session | null>;
  /**
   * Optional single-flight refresh callback available in mutable boundaries (Server Actions and
   * Route Handlers). Omit or return `null` in Server Component contexts where cookies are read-only.
   */
  readonly refreshSession?: (
    staleSession: Session | null,
    signal?: AbortSignal,
  ) => Promise<Session | null>;
  /** Endpoints that must NEVER trigger a refresh replay (prevents recursive auth loops). */
  readonly excludedRefreshPaths?: readonly string[];
}

const DEFAULT_EXCLUDED_REFRESH_PATHS: readonly string[] = [
  "/auth/login",
  "/auth/logout",
  "/auth/refresh",
];

function isRefreshExcludedEndpoint(endpoint: string, excluded: readonly string[]): boolean {
  const pathOnly = (endpoint.split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "") || "/";
  return excluded.some((item) => {
    const normalized = item.replace(/\/+$/, "") || "/";
    return pathOnly === normalized || pathOnly.endsWith(normalized);
  });
}

function canReplayAfterRefresh(
  method: HttpMethod,
  headers: HeadersInit | undefined,
  allowAuthReplay: boolean | undefined,
): boolean {
  if (method === "GET" || method === "HEAD") {
    return allowAuthReplay !== false;
  }
  if (allowAuthReplay !== true) {
    return false;
  }
  if (method === "PUT" || method === "DELETE") {
    return true;
  }
  // POST and PATCH require an explicit Idempotency-Key header even when opted in.
  const normalizedHeaders = new Headers(headers);
  const key = normalizedHeaders.get("idempotency-key")?.trim();
  return Boolean(key);
}

function attachSessionHeaders(
  headers: Headers,
  session: Session,
  transport: RestCredentialTransport,
): void {
  const creds = session.credentials;
  if (creds === undefined) return;

  if (transport.kind === "header") {
    if (creds.sessionId !== undefined && !headers.has(transport.headerName)) {
      headers.set(transport.headerName, creds.sessionId);
    }
    return;
  }

  const bearer = creds.accessToken ?? creds.sessionId;
  if (bearer !== undefined && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${bearer}`);
  }
}

/**
 * Wraps a dedicated P6 `HttpClient` with request-scoped server credential attachment, origin
 * pinning, `redirect: "error"`, and bounded single-flight refresh replay.
 *
 * The shared `src/lib/api/` core and `serverApi` remain completely authentication-independent.
 */
export function createAuthenticatedApiClient(options: AuthenticatedApiClientOptions): HttpClient {
  const transport: RestCredentialTransport = options.credentialTransport ?? { kind: "bearer" };
  const excludedPaths = options.excludedRefreshPaths ?? DEFAULT_EXCLUDED_REFRESH_PATHS;

  function resolveTrustedOrigin(): string {
    const raw = typeof options.baseUrl === "function" ? options.baseUrl() : options.baseUrl;
    if (raw === undefined || raw === "") {
      throw invalidRequest(
        "API_BASE_URL is not configured. Set it in .env.local to use authenticated server requests.",
      );
    }
    return new URL(raw).origin;
  }

  const underlyingClient = createHttpClient({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
    timeout: options.timeoutMs ?? 15_000,
    // Keep HTTP retries off so P7 TanStack Query remains the single retry owner and refresh never multiplies retries.
    retry: false,
    // Never follow HTTP redirects automatically when carrying Authorization / session headers.
    redirect: "error",
    hooks: createApiMonitoringHooks({
      getLogger: () => serverLogger,
      isEnabled: () => monitoringConfig.apiMetrics,
      redactUrls: true,
    }),
  });

  async function executeAuthenticated(
    method: HttpMethod,
    endpoint: string,
    requestOptions: (RequestOptions & AuthenticatedRequestExtras) | undefined,
  ): Promise<ApiResponse<unknown>> {
    const startedAtMs = Date.now();
    const totalTimeoutMs =
      requestOptions?.timeout === false
        ? undefined
        : (requestOptions?.timeout ?? options.timeoutMs ?? 15_000);

    const trustedOrigin = resolveTrustedOrigin();

    function remainingTimeout(): number | false {
      if (totalTimeoutMs === undefined) return false;
      const elapsed = Date.now() - startedAtMs;
      return Math.max(1, totalTimeoutMs - elapsed);
    }

    async function sendOnce(session: Session | null): Promise<ApiResponse<unknown>> {
      const perAttemptHeaders = new Headers(requestOptions?.headers);
      if (session !== null) {
        // Verify resolved endpoint stays on the configured trusted origin before attaching credentials.
        const probeClientOrigin = trustedOrigin;
        if (!probeClientOrigin.startsWith("http")) {
          throw invalidRequest("Trusted API origin must use http or https.");
        }
        attachSessionHeaders(perAttemptHeaders, session, transport);
      }

      const { allowAuthReplay: _ignored, ...cleanOptions } = requestOptions ?? {};
      return underlyingClient.requestWithMeta(endpoint, {
        ...cleanOptions,
        method,
        headers: perAttemptHeaders,
        // Authenticated responses are user-specific: default to `no-store` unless explicitly overridden.
        cache: cleanOptions.cache ?? "no-store",
        redirect: cleanOptions.redirect ?? "error",
        retry: false,
        timeout: remainingTimeout(),
      } as GenericRequestOptions);
    }

    const initialSession = await options.getSession(requestOptions?.signal);

    try {
      return await sendOnce(initialSession);
    } catch (error) {
      // Refresh is eligible ONLY on HTTP 401 (never 403, network, timeout, or excluded auth endpoints),
      // when a refresh handler is configured and replay is safe for this method.
      const refreshFn = options.refreshSession;
      const isEligible401 =
        isHttpError(error) &&
        error.status === 401 &&
        refreshFn !== undefined &&
        !isRefreshExcludedEndpoint(endpoint, excludedPaths) &&
        canReplayAfterRefresh(method, requestOptions?.headers, requestOptions?.allowAuthReplay);

      if (!isEligible401 || refreshFn === undefined) {
        throw error;
      }

      if (requestOptions?.signal?.aborted) {
        throw error;
      }

      let refreshedSession: Session | null;
      try {
        refreshedSession = await refreshFn(initialSession, requestOptions?.signal);
      } catch (refreshError) {
        // Temporary backend failure during refresh surfaces as unavailable; rejected refresh preserves original 401.
        if (isAuthenticationError(refreshError) && refreshError.kind === "unavailable") {
          throw refreshError;
        }
        throw error;
      }

      if (refreshedSession === null) {
        throw error;
      }

      // Maximum ONE replay (`sendOnce` is called directly, never recursively).
      return sendOnce(refreshedSession);
    }
  }

  async function data(
    method: HttpMethod,
    endpoint: string,
    reqOptions?: RequestOptions & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return (await executeAuthenticated(method, endpoint, reqOptions)).data;
  }

  function request<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<GenericRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<z.output<TSchema>>;
  function request<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<GenericRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function request<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<GenericRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<TData>;
  function request(
    endpoint: string,
    opts?: RequestOptions & { readonly method?: HttpMethod } & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return data(opts?.method ?? "GET", endpoint, opts);
  }

  function requestWithMeta<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<GenericRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<ApiResponse<z.output<TSchema>>>;
  function requestWithMeta<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<GenericRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ApiResponse<ParsedResponseMap[TMode]>>;
  function requestWithMeta<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<GenericRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<ApiResponse<TData>>;
  function requestWithMeta(
    endpoint: string,
    opts?: RequestOptions & { readonly method?: HttpMethod } & AuthenticatedRequestExtras,
  ): Promise<ApiResponse<unknown>> {
    return executeAuthenticated(opts?.method ?? "GET", endpoint, opts);
  }

  function get<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BodylessRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function get<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BodylessRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function get<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BodylessRequestOptions>,
  ): Promise<TData>;
  function get(endpoint: string, opts?: RequestOptions): Promise<unknown> {
    return data("GET", endpoint, opts);
  }

  function head<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BodylessRequestOptions, TSchema>,
  ): Promise<z.output<TSchema>>;
  function head<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BodylessRequestOptions, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function head<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BodylessRequestOptions>,
  ): Promise<TData>;
  function head(endpoint: string, opts?: RequestOptions): Promise<unknown> {
    return data("HEAD", endpoint, opts);
  }

  function post<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BaseRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<z.output<TSchema>>;
  function post<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BaseRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function post<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BaseRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<TData>;
  function post(
    endpoint: string,
    opts?: RequestOptions & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return data("POST", endpoint, opts);
  }

  function put<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BaseRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<z.output<TSchema>>;
  function put<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BaseRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function put<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BaseRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<TData>;
  function put(
    endpoint: string,
    opts?: RequestOptions & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return data("PUT", endpoint, opts);
  }

  function patch<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BaseRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<z.output<TSchema>>;
  function patch<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BaseRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function patch<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BaseRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<TData>;
  function patch(
    endpoint: string,
    opts?: RequestOptions & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return data("PATCH", endpoint, opts);
  }

  function remove<TSchema extends z.ZodType>(
    endpoint: string,
    opts: SchemaOptions<BaseRequestOptions & AuthenticatedRequestExtras, TSchema>,
  ): Promise<z.output<TSchema>>;
  function remove<TMode extends NonJsonParseMode>(
    endpoint: string,
    opts: ModeOptions<BaseRequestOptions & AuthenticatedRequestExtras, TMode>,
  ): Promise<ParsedResponseMap[TMode]>;
  function remove<TData = unknown>(
    endpoint: string,
    opts?: JsonOptions<BaseRequestOptions & AuthenticatedRequestExtras>,
  ): Promise<TData>;
  function remove(
    endpoint: string,
    opts?: RequestOptions & AuthenticatedRequestExtras,
  ): Promise<unknown> {
    return data("DELETE", endpoint, opts);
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

/**
 * Creates a Next.js server authenticated HTTP client bound to `cookies()` and an `AuthService`.
 *
 * Set `canPersistCookies: true` ONLY inside Server Actions and Route Handlers so refreshed
 * tokens can be written back to `HttpOnly` cookies. Server Component callers use the default
 * read-only mode (`canPersistCookies: false`).
 */
export function createNextAuthenticatedApi(
  options: {
    readonly service?: AuthService;
    readonly baseUrl?: string | (() => string | undefined);
    readonly canPersistCookies?: boolean;
    readonly credentialTransport?: RestCredentialTransport;
  } = {},
): HttpClient {
  const resolveService = () => options.service ?? getDefaultAuthService();
  const baseUrl =
    options.baseUrl ??
    (() => {
      const configured = serverEnv.API_BASE_URL;
      if (configured === undefined) {
        throw invalidRequest(
          "API_BASE_URL is not configured. Set it in .env.local to use serverAuthenticatedApi.",
        );
      }
      return configured;
    });

  return createAuthenticatedApiClient({
    baseUrl,
    credentialTransport: options.credentialTransport,
    getSession: async (signal) => {
      const cookieStore = await cookies();
      const lookup = await resolveService().readInternalSession(cookieStore, {
        signal,
        verifyWithBackend: false,
      });
      if (lookup.status === "authenticated") return lookup.session;
      if (
        lookup.status === "expired" &&
        lookup.staleSession !== undefined &&
        options.canPersistCookies
      ) {
        return resolveService().refreshInternal({ cookies: cookieStore, signal });
      }
      return null;
    },
    refreshSession: options.canPersistCookies
      ? async (_stale, signal) => {
          const cookieStore = await cookies();
          return resolveService().refreshInternal({ cookies: cookieStore, signal });
        }
      : undefined,
  });
}

/** Read-only authenticated server API client safe for Server Components (`cookies()` read-only). */
export const serverAuthenticatedApi: HttpClient = createNextAuthenticatedApi({
  canPersistCookies: false,
});

/** Mutable authenticated server API client for Server Actions and Route Handlers (persists rotated cookies). */
export const mutableAuthenticatedApi: HttpClient = createNextAuthenticatedApi({
  canPersistCookies: true,
});
