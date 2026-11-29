import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { clientEnv } from "@/config/env.client";
import { serverEnv } from "@/config/env.server";

import { createRestAuthAdapter } from "../adapters/rest-adapter";
import type {
  AuthAdapter,
  LoginOperationResult,
  LogoutOperationResult,
  SessionStore,
} from "../contracts";
import { AuthenticationError, isAuthenticationError, normalizeAdapterError } from "../errors";
import { buildLoginRedirectUrl, sanitizeRedirectPath } from "../redirects";
import type { AuthUser, LoginInput, PublicSession, Session } from "../types";
import { isTimestampExpired, loginInputSchema, sanitizeAuthUser, toPublicSession } from "../types";
import type { CookieMutator, CookieReader, ResolvedAuthCookieConfig } from "./cookies";
import {
  clearCsrfCookieValue,
  clearSessionCookieValue,
  readCsrfCookieValue,
  readSessionCookieValue,
  resolveAuthCookieConfig,
  writeCsrfCookieValue,
  writeSessionCookieValue,
} from "./cookies";
import type { HeaderLookup } from "./csrf";
import { issueCsrfToken, verifyCsrfRequest } from "./csrf";
import type { RefreshCoordinator } from "./refresh";
import { createRefreshCoordinator } from "./refresh";
import {
  decodeOpaqueCookieValue,
  encodeOpaqueCookieValue,
  generateOpaqueSessionId,
  sealSessionCookie,
  unsealSessionCookie,
} from "./session-codec";

export type SessionStrategy = "opaque" | "token";

export type SessionResolution =
  | {
      readonly status: "authenticated";
      readonly session: PublicSession;
      /** Internal opaque session handle (not a bearer token). */
      readonly sessionId: string;
    }
  | {
      readonly status: "unauthenticated";
      readonly reason: "missing" | "malformed" | "rejected";
    }
  | {
      readonly status: "expired";
      readonly refreshable: boolean;
    }
  | {
      readonly status: "unavailable";
      readonly error: AuthenticationError;
    };

export interface ClientAuthBootstrap {
  readonly initialSession: PublicSession | null;
  readonly initialError: string | null;
  readonly needsRefresh: boolean;
}

export interface RequireSessionOptions {
  /** Destination path preserved across login when redirecting. */
  readonly returnTo?: string;
  /** Login route path when `onUnauthenticated` is `"redirect"`. Default `"/login"`. */
  readonly loginPath?: string;
  /**
   * `"redirect"` (default for Server Components) redirects to `loginPath`;
   * `"throw"` throws `AuthenticationError` (use in Server Actions and Route Handlers).
   */
  readonly onUnauthenticated?: "redirect" | "throw";
}

export interface AuthServiceConfig {
  readonly adapter: AuthAdapter;
  readonly strategy?: SessionStrategy;
  readonly secret?: string;
  readonly sessionStore?: SessionStore;
  readonly cookieConfig?: ResolvedAuthCookieConfig;
  readonly isProduction?: boolean;
  readonly trustedOrigins?: readonly string[];
  readonly trustProxy?: boolean;
  readonly loginPath?: string;
  readonly defaultPostLoginRedirect?: string;
  readonly defaultPostLogoutRedirect?: string;
  readonly refreshCoordinator?: RefreshCoordinator;
}

export interface LoginContext {
  readonly cookies: CookieMutator;
  readonly headers?: HeaderLookup;
  readonly method?: string;
  readonly returnTo?: string | null;
  readonly requireCsrfToken?: boolean;
  readonly submittedCsrfToken?: string;
  readonly signal?: AbortSignal;
}

export interface LogoutContext {
  readonly cookies: CookieMutator;
  readonly headers?: HeaderLookup;
  readonly method?: string;
  readonly redirectTo?: string | null;
  readonly requireCsrfToken?: boolean;
  readonly submittedCsrfToken?: string;
  readonly signal?: AbortSignal;
}

export interface RefreshContext {
  readonly cookies: CookieMutator;
  readonly headers?: HeaderLookup;
  readonly method?: string;
  readonly requireCsrfToken?: boolean;
  readonly submittedCsrfToken?: string;
  readonly signal?: AbortSignal;
}

/** Internal server-only lookup result carrying credentials for `serverAuthenticatedApi` and refresh. */
export type InternalSessionLookup =
  | { readonly status: "authenticated"; readonly session: Session }
  | { readonly status: "expired"; readonly refreshable: boolean; readonly staleSession?: Session }
  | { readonly status: "unauthenticated"; readonly reason: "missing" | "malformed" | "rejected" }
  | { readonly status: "unavailable"; readonly error: AuthenticationError };

export interface AuthService {
  readonly cookieConfig: ResolvedAuthCookieConfig;
  readonly refreshCoordinator: RefreshCoordinator;
  readonly adapter: AuthAdapter;
  /** Internal server-only session reader; never pass returned `Session` to Client Components. */
  readInternalSession(
    cookiesReader: CookieReader,
    options?: { readonly signal?: AbortSignal; readonly verifyWithBackend?: boolean },
  ): Promise<InternalSessionLookup>;
  resolveSessionFromCookies(
    cookiesReader: CookieReader,
    options?: { readonly signal?: AbortSignal },
  ): Promise<SessionResolution>;
  login(input: unknown, context: LoginContext): Promise<LoginOperationResult>;
  logout(context: LogoutContext): Promise<LogoutOperationResult>;
  refresh(context: RefreshContext): Promise<PublicSession>;
  /** Internal refresh returning full `Session` for authenticated server API replay. */
  refreshInternal(context: RefreshContext): Promise<Session>;
  issueCsrf(cookiesMutator: CookieMutator, sessionId?: string): string;
}

const ACCESS_TOKEN_CLOCK_SKEW_MS = 5_000;

function hasRefreshCapability(adapter: AuthAdapter, session: Session): boolean {
  if (!adapter.capabilities.refresh || typeof adapter.refresh !== "function") return false;
  const creds = session.credentials;
  if (creds === undefined) return false;
  if (creds.refreshToken === undefined && creds.sessionId === undefined) return false;
  return !isTimestampExpired(creds.refreshTokenExpiresAt);
}

/**
 * Creates a backend-independent server authentication service with explicit cookie, session
 * strategy, CSRF, and single-flight refresh coordination.
 */
export function createAuthService(config: AuthServiceConfig): AuthService {
  const isProduction = config.isProduction ?? serverEnv.NODE_ENV === "production";
  const strategy: SessionStrategy = config.strategy ?? "opaque";
  const secret = config.secret;

  if (strategy === "token" && config.sessionStore === undefined) {
    if (typeof secret !== "string" || secret.length < 32) {
      throw new AuthenticationError({
        kind: "invalid-configuration",
        message:
          'AUTH_SECRET (>= 32 characters) is required when using the "token" session strategy.',
      });
    }
  }

  const cookieConfig = config.cookieConfig ?? resolveAuthCookieConfig({ isProduction });
  const coordinator = config.refreshCoordinator ?? createRefreshCoordinator();
  const loginPath = config.loginPath ?? "/login";
  const defaultLoginRedirect = config.defaultPostLoginRedirect ?? "/";
  const defaultLogoutRedirect = config.defaultPostLogoutRedirect ?? "/";

  async function persistSession(cookiesMutator: CookieMutator, session: Session): Promise<void> {
    if (config.sessionStore !== undefined) {
      await config.sessionStore.set(session);
      const cookieVal = encodeOpaqueCookieValue(session.id, {
        secret,
        cookieName: cookieConfig.sessionCookieName,
      });
      writeSessionCookieValue(cookiesMutator, cookieConfig, cookieVal, session.expiresAt);
      return;
    }

    if (strategy === "token") {
      if (secret === undefined) {
        throw new AuthenticationError({
          kind: "invalid-configuration",
          message: 'AUTH_SECRET is required when using the "token" session strategy.',
        });
      }
      const sealed = sealSessionCookie(session, secret, cookieConfig.sessionCookieName);
      writeSessionCookieValue(cookiesMutator, cookieConfig, sealed, session.expiresAt);
      return;
    }

    // "opaque" strategy: if `secret` is present, seal the envelope so user metadata + sessionId
    // stay tamper-proof; otherwise store only the backend's opaque `sessionId`.
    if (secret !== undefined && secret.length >= 32) {
      const sealed = sealSessionCookie(session, secret, cookieConfig.sessionCookieName);
      writeSessionCookieValue(cookiesMutator, cookieConfig, sealed, session.expiresAt);
      return;
    }

    const opaqueHandle = session.credentials?.sessionId ?? session.id;
    const encoded = encodeOpaqueCookieValue(opaqueHandle, {
      cookieName: cookieConfig.sessionCookieName,
    });
    writeSessionCookieValue(cookiesMutator, cookieConfig, encoded, session.expiresAt);
  }

  async function decodeStoredSession(
    rawCookie: string,
  ): Promise<
    | { readonly kind: "session"; readonly session: Session }
    | { readonly kind: "opaque-only"; readonly sessionId: string }
    | { readonly kind: "invalid" }
  > {
    if (config.sessionStore !== undefined) {
      const handle = decodeOpaqueCookieValue(rawCookie, {
        secret,
        cookieName: cookieConfig.sessionCookieName,
      });
      if (handle === null) return { kind: "invalid" };
      const stored = await config.sessionStore.get(handle);
      if (stored === null) return { kind: "invalid" };
      return { kind: "session", session: stored };
    }

    if (strategy === "token" || (secret !== undefined && secret.length >= 32)) {
      if (secret === undefined) return { kind: "invalid" };
      const unsealed = unsealSessionCookie(rawCookie, secret, cookieConfig.sessionCookieName);
      if (unsealed === null) return { kind: "invalid" };
      return { kind: "session", session: unsealed };
    }

    const opaqueId = decodeOpaqueCookieValue(rawCookie, {
      cookieName: cookieConfig.sessionCookieName,
    });
    if (opaqueId === null) return { kind: "invalid" };
    return { kind: "opaque-only", sessionId: opaqueId };
  }

  async function readInternalSession(
    cookiesReader: CookieReader,
    options: { readonly signal?: AbortSignal; readonly verifyWithBackend?: boolean } = {},
  ): Promise<InternalSessionLookup> {
    const rawCookie = readSessionCookieValue(cookiesReader, cookieConfig);
    if (rawCookie === undefined) {
      return { status: "unauthenticated", reason: "missing" };
    }

    let decoded: Awaited<ReturnType<typeof decodeStoredSession>>;
    try {
      decoded = await decodeStoredSession(rawCookie);
    } catch (error) {
      if (isAuthenticationError(error) && error.kind === "invalid-configuration") {
        throw error;
      }
      return { status: "unavailable", error: normalizeAdapterError(error, "session") };
    }

    if (decoded.kind === "invalid") {
      return { status: "unauthenticated", reason: "malformed" };
    }

    if (decoded.kind === "opaque-only") {
      try {
        const verified = await config.adapter.getSession({
          sessionId: decoded.sessionId,
          signal: options.signal,
        });
        if (verified.status === "unauthenticated") {
          return { status: "unauthenticated", reason: "rejected" };
        }
        if (verified.status === "expired") {
          return { status: "expired", refreshable: false };
        }
        const nowIso = new Date().toISOString();
        const expiresAt =
          verified.expiresAt ??
          new Date(Date.now() + cookieConfig.maxAgeSeconds * 1000).toISOString();
        if (isTimestampExpired(expiresAt)) {
          return { status: "expired", refreshable: false };
        }
        const session: Session = {
          id: verified.sessionId ?? decoded.sessionId,
          user: sanitizeAuthUser(verified.user),
          issuedAt: nowIso,
          expiresAt,
          credentials: { sessionId: verified.sessionId ?? decoded.sessionId },
        };
        return { status: "authenticated", session };
      } catch (error) {
        const normalized = normalizeAdapterError(error, "session");
        if (normalized.kind === "unauthenticated") {
          return { status: "unauthenticated", reason: "rejected" };
        }
        if (normalized.kind === "session-expired") {
          return { status: "expired", refreshable: false };
        }
        return { status: "unavailable", error: normalized };
      }
    }

    const stored = decoded.session;
    const refreshable = hasRefreshCapability(config.adapter, stored);

    if (isTimestampExpired(stored.expiresAt)) {
      return {
        status: "expired",
        refreshable,
        ...(refreshable ? { staleSession: stored } : {}),
      };
    }

    if (
      isTimestampExpired(
        stored.credentials?.accessTokenExpiresAt,
        Date.now(),
        ACCESS_TOKEN_CLOCK_SKEW_MS,
      )
    ) {
      return {
        status: "expired",
        refreshable,
        ...(refreshable ? { staleSession: stored } : {}),
      };
    }

    if (options.verifyWithBackend === false) {
      return { status: "authenticated", session: stored };
    }

    try {
      const verified = await config.adapter.getSession({
        sessionId: stored.credentials?.sessionId,
        accessToken: stored.credentials?.accessToken,
        signal: options.signal,
      });

      if (verified.status === "unauthenticated") {
        return { status: "unauthenticated", reason: "rejected" };
      }
      if (verified.status === "expired") {
        return {
          status: "expired",
          refreshable,
          ...(refreshable ? { staleSession: stored } : {}),
        };
      }

      const effectiveExpiry = verified.expiresAt ?? stored.expiresAt;
      if (isTimestampExpired(effectiveExpiry)) {
        return {
          status: "expired",
          refreshable,
          ...(refreshable ? { staleSession: stored } : {}),
        };
      }

      const verifiedSession: Session = {
        ...stored,
        user: sanitizeAuthUser(verified.user),
        expiresAt: effectiveExpiry,
      };
      return { status: "authenticated", session: verifiedSession };
    } catch (error) {
      const normalized = normalizeAdapterError(error, "session");
      if (normalized.kind === "unauthenticated") {
        return { status: "unauthenticated", reason: "rejected" };
      }
      if (normalized.kind === "session-expired") {
        return {
          status: "expired",
          refreshable,
          ...(refreshable ? { staleSession: stored } : {}),
        };
      }
      return { status: "unavailable", error: normalized };
    }
  }

  async function resolveSessionFromCookies(
    cookiesReader: CookieReader,
    options?: { readonly signal?: AbortSignal },
  ): Promise<SessionResolution> {
    const internal = await readInternalSession(cookiesReader, options);
    switch (internal.status) {
      case "authenticated":
        return {
          status: "authenticated",
          session: toPublicSession(internal.session),
          sessionId: internal.session.id,
        };
      case "unauthenticated":
        return internal;
      case "expired":
        return { status: "expired", refreshable: internal.refreshable };
      case "unavailable":
        return internal;
    }
  }

  function verifyContextCsrf(context: {
    readonly cookies: CookieReader;
    readonly headers?: HeaderLookup;
    readonly method?: string;
    readonly requireCsrfToken?: boolean;
    readonly submittedCsrfToken?: string;
    readonly sessionId?: string;
  }): void {
    if (context.headers === undefined) return;
    verifyCsrfRequest({
      method: context.method ?? "POST",
      headers: context.headers,
      trustedOrigins: config.trustedOrigins,
      trustProxy: config.trustProxy,
      isProduction,
      requireToken: context.requireCsrfToken,
      cookieToken: readCsrfCookieValue(context.cookies, cookieConfig),
      submittedToken: context.submittedCsrfToken,
      secret,
      sessionId: context.sessionId,
    });
  }

  function issueCsrf(cookiesMutator: CookieMutator, sessionId?: string): string {
    const token = issueCsrfToken({ secret, sessionId });
    writeCsrfCookieValue(cookiesMutator, cookieConfig, token);
    return token;
  }

  async function removePreviousSessionState(cookiesReader: CookieReader): Promise<void> {
    const rawExisting = readSessionCookieValue(cookiesReader, cookieConfig);
    if (rawExisting === undefined) return;
    try {
      const previous = await decodeStoredSession(rawExisting);
      if (previous.kind === "session") {
        coordinator.invalidateSession(previous.session.id);
        if (config.sessionStore !== undefined) {
          await config.sessionStore.delete(previous.session.id);
        }
      } else if (previous.kind === "opaque-only") {
        coordinator.invalidateSession(previous.sessionId);
      }
    } catch {
      // Best-effort cleanup of any previous session handle before rotation.
    }
  }

  async function login(input: unknown, context: LoginContext): Promise<LoginOperationResult> {
    try {
      verifyContextCsrf(context);

      const parsedInput = loginInputSchema.safeParse(input);
      if (!parsedInput.success) {
        const validationError = new AuthenticationError({
          kind: "invalid-input",
          fieldErrors: parsedInput.error.issues.map((issue) => ({
            field: issue.path.map(String).join("."),
            message: issue.message,
          })),
        });
        return { status: "failed", error: validationError.toJSON() };
      }

      if (strategy === "opaque" && config.sessionStore === undefined && secret === undefined) {
        // Opaque stateless cookie mode requires the backend to issue an opaque `sessionId`.
      }

      const authResult = await config.adapter.login(parsedInput.data, { signal: context.signal });
      if (isTimestampExpired(authResult.expiresAt)) {
        throw new AuthenticationError({ kind: "unexpected" });
      }

      if (
        strategy === "opaque" &&
        config.sessionStore === undefined &&
        secret === undefined &&
        authResult.sessionId === undefined
      ) {
        throw new AuthenticationError({
          kind: "invalid-configuration",
          message:
            "Backend returned tokens without an opaque sessionId. Set AUTH_SESSION_STRATEGY=token and configure AUTH_SECRET.",
        });
      }

      // Session fixation defense: invalidate any pre-login session and generate a fresh handle.
      await removePreviousSessionState(context.cookies);

      const nowIso = new Date().toISOString();
      let freshSessionId: string;
      if (strategy === "opaque" && config.sessionStore === undefined && secret === undefined) {
        if (authResult.sessionId === undefined) {
          throw new AuthenticationError({ kind: "invalid-configuration" });
        }
        freshSessionId = authResult.sessionId;
      } else {
        freshSessionId = generateOpaqueSessionId();
      }

      const session: Session = {
        id: freshSessionId,
        user: sanitizeAuthUser(authResult.user),
        issuedAt: authResult.issuedAt ?? nowIso,
        expiresAt: authResult.expiresAt,
        credentials: {
          ...(authResult.sessionId === undefined ? {} : { sessionId: authResult.sessionId }),
          ...(authResult.accessToken === undefined ? {} : { accessToken: authResult.accessToken }),
          ...(authResult.refreshToken === undefined
            ? {}
            : { refreshToken: authResult.refreshToken }),
          ...(authResult.accessTokenExpiresAt === undefined
            ? {}
            : { accessTokenExpiresAt: authResult.accessTokenExpiresAt }),
          ...(authResult.refreshTokenExpiresAt === undefined
            ? {}
            : { refreshTokenExpiresAt: authResult.refreshTokenExpiresAt }),
        },
      };

      await persistSession(context.cookies, session);
      issueCsrf(context.cookies, session.id);

      const redirectTo = sanitizeRedirectPath(context.returnTo, {
        fallback: defaultLoginRedirect,
        disallowedPaths: [loginPath],
      });

      return {
        status: "authenticated",
        session: toPublicSession(session),
        redirectTo,
      };
    } catch (error) {
      const normalized = isAuthenticationError(error)
        ? error
        : normalizeAdapterError(error, "login");
      return {
        status: "failed",
        error: normalized.toJSON(),
      };
    }
  }

  async function logout(context: LogoutContext): Promise<LogoutOperationResult> {
    if (context.method !== undefined || context.headers !== undefined) {
      verifyContextCsrf({
        cookies: context.cookies,
        headers: context.headers,
        method: context.method ?? "POST",
        requireCsrfToken: context.requireCsrfToken,
        submittedCsrfToken: context.submittedCsrfToken,
      });
    }

    const redirectTo = sanitizeRedirectPath(context.redirectTo, {
      fallback: defaultLogoutRedirect,
      allowLoginPaths: true,
    });

    const rawCookie = readSessionCookieValue(context.cookies, cookieConfig);
    let existingSession: Session | undefined;
    let existingOpaqueId: string | undefined;

    if (rawCookie !== undefined) {
      try {
        const decoded = await decodeStoredSession(rawCookie);
        if (decoded.kind === "session") {
          existingSession = decoded.session;
        } else if (decoded.kind === "opaque-only") {
          existingOpaqueId = decoded.sessionId;
        }
      } catch {
        // Malformed cookies are still cleared locally below.
      }
    }

    const sessionIdToInvalidate = existingSession?.id ?? existingOpaqueId;
    if (sessionIdToInvalidate !== undefined) {
      coordinator.invalidateSession(sessionIdToInvalidate);
    }

    // Local session teardown ALWAYS executes, even if external store or backend revocation fails.
    try {
      if (config.sessionStore !== undefined && existingSession !== undefined) {
        await config.sessionStore.delete(existingSession.id);
      }
    } finally {
      clearSessionCookieValue(context.cookies, cookieConfig);
      clearCsrfCookieValue(context.cookies, cookieConfig);
    }

    const sessionIdForBackend = existingSession?.credentials?.sessionId ?? existingOpaqueId;
    const accessToken = existingSession?.credentials?.accessToken;
    const refreshToken = existingSession?.credentials?.refreshToken;
    const hasCredentials =
      sessionIdForBackend !== undefined || accessToken !== undefined || refreshToken !== undefined;

    if (!hasCredentials) {
      return {
        localCleared: true,
        remoteRevoked: false,
        revocationStatus: "no-session",
        redirectTo,
      };
    }

    if (!config.adapter.capabilities.revoke || typeof config.adapter.logout !== "function") {
      return {
        localCleared: true,
        remoteRevoked: false,
        revocationStatus: "not-supported",
        redirectTo,
      };
    }

    try {
      const outcome = await config.adapter.logout({
        sessionId: sessionIdForBackend,
        accessToken,
        refreshToken,
        signal: context.signal,
      });
      return {
        localCleared: true,
        remoteRevoked: outcome.revoked,
        revocationStatus: outcome.revoked ? "revoked" : "backend-failed",
        redirectTo,
      };
    } catch {
      return {
        localCleared: true,
        remoteRevoked: false,
        revocationStatus: "backend-failed",
        redirectTo,
      };
    }
  }

  async function refreshInternal(context: RefreshContext): Promise<Session> {
    const rawCookie = readSessionCookieValue(context.cookies, cookieConfig);
    if (rawCookie === undefined) {
      throw new AuthenticationError({ kind: "unauthenticated" });
    }

    const decoded = await decodeStoredSession(rawCookie);
    if (decoded.kind !== "session") {
      clearSessionCookieValue(context.cookies, cookieConfig);
      throw new AuthenticationError({ kind: "unauthenticated" });
    }

    const currentSession = decoded.session;
    verifyContextCsrf({
      ...context,
      sessionId: currentSession.id,
    });

    try {
      const nextSession = await coordinator.refresh({
        session: currentSession,
        adapter: config.adapter,
        signal: context.signal,
        getActiveSessionId: async () => {
          const latestRaw = readSessionCookieValue(context.cookies, cookieConfig);
          if (latestRaw === undefined) return undefined;
          const latestDecoded = await decodeStoredSession(latestRaw);
          return latestDecoded.kind === "session" ? latestDecoded.session.id : undefined;
        },
        onSessionRotated: async (rotated) => {
          await persistSession(context.cookies, rotated);
        },
      });
      return nextSession;
    } catch (error) {
      const normalized = isAuthenticationError(error)
        ? error
        : normalizeAdapterError(error, "refresh");
      // Clear cookies only when credentials were permanently rejected; preserve on transient 5xx/network blips.
      if (normalized.kind === "refresh-rejected" || normalized.kind === "unauthenticated") {
        if (config.sessionStore !== undefined) {
          await config.sessionStore.delete(currentSession.id);
        }
        clearSessionCookieValue(context.cookies, cookieConfig);
        clearCsrfCookieValue(context.cookies, cookieConfig);
      }
      throw normalized;
    }
  }

  async function refresh(context: RefreshContext): Promise<PublicSession> {
    const nextSession = await refreshInternal(context);
    return toPublicSession(nextSession);
  }

  return Object.freeze({
    cookieConfig,
    refreshCoordinator: coordinator,
    adapter: config.adapter,
    readInternalSession,
    resolveSessionFromCookies,
    login,
    logout,
    refresh,
    refreshInternal,
    issueCsrf,
  });
}

function parseTrustedOriginsFromEnv(): readonly string[] {
  const origins = new Set<string>();
  if (clientEnv.NEXT_PUBLIC_APP_URL !== undefined) {
    origins.add(new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin);
  }
  if (serverEnv.AUTH_TRUSTED_ORIGINS !== undefined) {
    for (const part of serverEnv.AUTH_TRUSTED_ORIGINS.split(",")) {
      const trimmed = part.trim();
      if (trimmed !== "") origins.add(new URL(trimmed).origin);
    }
  }
  return [...origins];
}

function createEnvRestAdapter(): AuthAdapter {
  return createRestAuthAdapter({
    baseUrl: () => {
      const configured = serverEnv.AUTH_API_BASE_URL ?? serverEnv.API_BASE_URL;
      if (configured === undefined) {
        throw new AuthenticationError({
          kind: "invalid-configuration",
          message:
            "Authentication backend URL is not configured. Set AUTH_API_BASE_URL or API_BASE_URL in .env.local.",
        });
      }
      return configured;
    },
    sessionMode: serverEnv.AUTH_SESSION_STRATEGY ?? "opaque",
  });
}

/**
 * Binds an `AuthService` to Next.js App Router `cookies()`, `headers()`, `redirect()`, and
 * request-scoped `React.cache()` memoization.
 */
export function createNextAuthRuntime(serviceConfig?: Partial<AuthServiceConfig>) {
  let cachedService: AuthService | undefined;

  function getService(): AuthService {
    if (cachedService !== undefined) return cachedService;
    cachedService = createAuthService({
      adapter: serviceConfig?.adapter ?? createEnvRestAdapter(),
      strategy: serviceConfig?.strategy ?? serverEnv.AUTH_SESSION_STRATEGY ?? "opaque",
      secret: serviceConfig?.secret ?? serverEnv.AUTH_SECRET,
      sessionStore: serviceConfig?.sessionStore,
      cookieConfig: serviceConfig?.cookieConfig,
      isProduction: serviceConfig?.isProduction ?? serverEnv.NODE_ENV === "production",
      trustedOrigins: serviceConfig?.trustedOrigins ?? parseTrustedOriginsFromEnv(),
      trustProxy: serviceConfig?.trustProxy ?? serverEnv.AUTH_TRUST_PROXY === "true",
      loginPath: serviceConfig?.loginPath ?? "/login",
      defaultPostLoginRedirect: serviceConfig?.defaultPostLoginRedirect ?? "/",
      defaultPostLogoutRedirect: serviceConfig?.defaultPostLogoutRedirect ?? "/",
      refreshCoordinator: serviceConfig?.refreshCoordinator,
    });
    return cachedService;
  }

  /** Request-scoped session resolution: runs at most once per RSC render pass and never caches across requests. */
  const resolveSession = cache(async (): Promise<SessionResolution> => {
    const cookieStore = await cookies();
    const service = getService();
    return service.resolveSessionFromCookies(cookieStore);
  });

  async function getSession(): Promise<PublicSession | null> {
    const resolution = await resolveSession();
    if (resolution.status === "authenticated") return resolution.session;
    if (resolution.status === "unavailable") throw resolution.error;
    return null;
  }

  async function getCurrentUser(): Promise<AuthUser | null> {
    const session = await getSession();
    return session?.user ?? null;
  }

  async function requireSession(options: RequireSessionOptions = {}): Promise<PublicSession> {
    const resolution = await resolveSession();
    if (resolution.status === "authenticated") {
      return resolution.session;
    }
    if (resolution.status === "unavailable") {
      throw resolution.error;
    }

    const mode = options.onUnauthenticated ?? "redirect";
    if (mode === "throw") {
      throw new AuthenticationError({
        kind: resolution.status === "expired" ? "session-expired" : "unauthenticated",
      });
    }

    const loginTarget = buildLoginRedirectUrl(
      options.loginPath ?? serviceConfig?.loginPath ?? "/login",
      options.returnTo,
    );
    return redirect(loginTarget);
  }

  async function getClientAuthBootstrap(): Promise<ClientAuthBootstrap> {
    const resolution = await resolveSession();
    if (resolution.status === "authenticated") {
      return {
        initialSession: resolution.session,
        initialError: null,
        needsRefresh: false,
      };
    }
    if (resolution.status === "unavailable") {
      return {
        initialSession: null,
        initialError: resolution.error.message,
        needsRefresh: false,
      };
    }
    return {
      initialSession: null,
      initialError: null,
      needsRefresh: resolution.status === "expired" && resolution.refreshable,
    };
  }

  async function loginWithCredentials(
    input: LoginInput,
    options: { readonly returnTo?: string | null; readonly signal?: AbortSignal } = {},
  ): Promise<LoginOperationResult> {
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    return getService().login(input, {
      cookies: cookieStore,
      headers: requestHeaders,
      method: "POST",
      returnTo: options.returnTo,
      signal: options.signal,
    });
  }

  async function logoutSession(
    options: { readonly redirectTo?: string | null; readonly signal?: AbortSignal } = {},
  ): Promise<LogoutOperationResult> {
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    return getService().logout({
      cookies: cookieStore,
      headers: requestHeaders,
      method: "POST",
      redirectTo: options.redirectTo,
      signal: options.signal,
    });
  }

  async function refreshCurrentSession(
    options: { readonly signal?: AbortSignal } = {},
  ): Promise<PublicSession> {
    const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
    return getService().refresh({
      cookies: cookieStore,
      headers: requestHeaders,
      method: "POST",
      signal: options.signal,
    });
  }

  return Object.freeze({
    getService,
    resolveSession,
    getSession,
    getCurrentUser,
    requireSession,
    getClientAuthBootstrap,
    loginWithCredentials,
    logoutSession,
    refreshCurrentSession,
  });
}

const defaultRuntime = createNextAuthRuntime();

export const resolveSession = defaultRuntime.resolveSession;
export const getSession = defaultRuntime.getSession;
export const getCurrentUser = defaultRuntime.getCurrentUser;
export const requireSession = defaultRuntime.requireSession;
export const getClientAuthBootstrap = defaultRuntime.getClientAuthBootstrap;
export const loginWithCredentials = defaultRuntime.loginWithCredentials;
export const logoutSession = defaultRuntime.logoutSession;
export const refreshCurrentSession = defaultRuntime.refreshCurrentSession;
export const getDefaultAuthService = defaultRuntime.getService;
