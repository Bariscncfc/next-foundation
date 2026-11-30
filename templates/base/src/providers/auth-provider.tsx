"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";

import {
  AuthContext,
  type AuthContextValue,
  type ClientLoginRequest,
  type ClientLogoutOptions,
} from "@/lib/auth/client/auth-context";
import {
  type AuthCacheGuard,
  clearPrivateQueryCache,
  createAuthCacheGuard,
} from "@/lib/auth/client/query-isolation";
import type { LoginOperationResult, LogoutOperationResult } from "@/lib/auth/contracts";
import { AuthenticationError, type SerializedAuthenticationError } from "@/lib/auth/errors";
import { sanitizeRedirectPath } from "@/lib/auth/redirects";
import {
  type AuthStatus,
  type PublicSession,
  publicSessionSchema,
  toPublicSession,
} from "@/lib/auth/types";

const EMPTY_LIST: readonly string[] = Object.freeze([]);

const serializedAuthErrorSchema = z.object({
  name: z.string().default("AuthenticationError"),
  kind: z.enum([
    "invalid-credentials",
    "unauthenticated",
    "session-expired",
    "unauthorized",
    "refresh-rejected",
    "csrf-rejected",
    "invalid-input",
    "invalid-configuration",
    "session-too-large",
    "rate-limited",
    "unavailable",
    "cancelled",
    "unexpected",
  ]),
  message: z.string(),
  status: z.number(),
  code: z.string().optional(),
  requestId: z.string().optional(),
  retryable: z.boolean(),
  retryAfterMs: z.number().optional(),
  fieldErrors: z
    .array(
      z.object({
        field: z.string(),
        message: z.string(),
        code: z.string().optional(),
      }),
    )
    .default([]),
});

function extractServerAuthError(
  payload: unknown,
  fallback: SerializedAuthenticationError,
): SerializedAuthenticationError {
  if (typeof payload !== "object" || payload === null || !("error" in payload)) {
    return fallback;
  }
  const parsed = serializedAuthErrorSchema.safeParse(payload.error);
  if (!parsed.success) return fallback;
  return {
    name: parsed.data.name,
    kind: parsed.data.kind,
    message: parsed.data.message,
    status: parsed.data.status,
    code: parsed.data.code,
    requestId: parsed.data.requestId,
    retryable: parsed.data.retryable,
    retryAfterMs: parsed.data.retryAfterMs,
    fieldErrors: parsed.data.fieldErrors,
  };
}

export interface AuthProviderEndpoints {
  /** Same-origin GET endpoint returning `{ session: PublicSession | null }`. */
  readonly session?: string;
  /** Same-origin POST endpoint accepting `ClientLoginRequest` and returning `LoginOperationResult`. */
  readonly login?: string;
  /** Same-origin POST endpoint clearing cookies and returning `LogoutOperationResult`. */
  readonly logout?: string;
  /** Same-origin POST endpoint rotating session credentials and returning `{ session: PublicSession }`. */
  readonly refresh?: string;
}

export interface AuthProviderActions {
  readonly login?: (this: void, input: ClientLoginRequest) => Promise<LoginOperationResult>;
  readonly logout?: (this: void, options?: ClientLogoutOptions) => Promise<LogoutOperationResult>;
  readonly refresh?: (this: void) => Promise<PublicSession | null>;
  readonly revalidate?: (this: void) => Promise<PublicSession | null>;
}

export interface AuthProviderProps {
  readonly children: ReactNode;
  /**
   * Server-resolved `PublicSession | null` from `getSession()` or `getClientAuthBootstrap()`.
   * Passing `undefined` without a `session` endpoint leaves status `"unauthenticated"`; passing
   * `undefined` WITH `endpoints.session` starts in `"loading"` and fetches once on mount.
   */
  readonly initialSession?: PublicSession | null;
  /** Server-reported temporary session outage message from `getClientAuthBootstrap()`. */
  readonly initialError?: string | null;
  /** Signals that an expired session has refresh credentials and should renew via `refresh` on mount. */
  readonly needsInitialRefresh?: boolean;
  /** Optional CSRF token forwarded in `x-csrf-token` on same-origin endpoint mutations. */
  readonly csrfToken?: string;
  readonly endpoints?: AuthProviderEndpoints;
  readonly actions?: AuthProviderActions;
  /** Optional callbacks to reset user-scoped Zustand stores during logout or identity switches. */
  readonly resetStores?: readonly (() => void)[];
  /** Navigate automatically to `result.redirectTo` after `login` / `logout`. Default `false`. */
  readonly navigateOnAuthChange?: boolean;
}

interface InternalAuthState {
  readonly status: AuthStatus;
  readonly session: PublicSession | null;
  readonly error: string | null;
  /** Tracks the `initialSession` prop snapshot so server refreshes synchronize without an effect setState. */
  readonly syncedProp: PublicSession | null | undefined;
}

function computeStateFromProps(props: {
  readonly initialSession: PublicSession | null | undefined;
  readonly initialError: string | null | undefined;
  readonly hasSessionSource: boolean;
  readonly needsInitialRefresh: boolean | undefined;
}): InternalAuthState {
  if (props.initialError) {
    return {
      status: "error",
      session: null,
      error: props.initialError,
      syncedProp: props.initialSession,
    };
  }
  if (props.initialSession !== undefined) {
    if (props.initialSession !== null) {
      return {
        status: "authenticated",
        session: toPublicSession(props.initialSession),
        error: null,
        syncedProp: props.initialSession,
      };
    }
    if (props.needsInitialRefresh) {
      return { status: "loading", session: null, error: null, syncedProp: props.initialSession };
    }
    return {
      status: "unauthenticated",
      session: null,
      error: null,
      syncedProp: props.initialSession,
    };
  }
  if (props.hasSessionSource) {
    return { status: "loading", session: null, error: null, syncedProp: props.initialSession };
  }
  return {
    status: "unauthenticated",
    session: null,
    error: null,
    syncedProp: props.initialSession,
  };
}

function parsePublicSessionEnvelope(payload: unknown): PublicSession | null {
  if (payload === null || payload === undefined) return null;
  if (typeof payload === "object" && "session" in payload) {
    const inner = (payload as { readonly session: unknown }).session;
    if (inner === null || inner === undefined) return null;
    const parsedInner = publicSessionSchema.safeParse(inner);
    return parsedInner.success ? toPublicSession(parsedInner.data) : null;
  }
  const direct = publicSessionSchema.safeParse(payload);
  return direct.success ? toPublicSession(direct.data) : null;
}

/**
 * Scoped client authentication provider.
 *
 * Mount inside authenticated or showcase route-group layouts rather than forcing all public
 * routes in the root layout to read cookies dynamically.
 */
export function AuthProvider({
  children,
  initialSession,
  initialError,
  needsInitialRefresh,
  csrfToken,
  endpoints,
  actions,
  resetStores,
  navigateOnAuthChange = false,
}: AuthProviderProps) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const sessionEndpoint = endpoints?.session;
  const loginEndpoint = endpoints?.login;
  const logoutEndpoint = endpoints?.logout;
  const refreshEndpoint = endpoints?.refresh;

  const loginAction = actions?.login;
  const logoutAction = actions?.logout;
  const refreshAction = actions?.refresh;
  const revalidateAction = actions?.revalidate;

  const hasSessionSource = Boolean(sessionEndpoint || revalidateAction);

  const [state, setState] = useState<InternalAuthState>(() =>
    computeStateFromProps({
      initialSession,
      initialError,
      hasSessionSource,
      needsInitialRefresh,
    }),
  );

  // React-idiomatic render-time prop adjustment when a Server Component re-renders with a new `initialSession`.
  if (initialSession !== undefined && state.syncedProp !== initialSession) {
    setState(
      computeStateFromProps({
        initialSession,
        initialError,
        hasSessionSource,
        needsInitialRefresh: false,
      }),
    );
  }

  const requestGenerationRef = useRef(0);
  const resetStoresRef = useRef(resetStores);
  const currentSessionRef = useRef(state.session);

  useEffect(() => {
    resetStoresRef.current = resetStores;
  }, [resetStores]);

  useEffect(() => {
    currentSessionRef.current = state.session;
  }, [state.session]);

  const cacheGuardRef = useRef<AuthCacheGuard | null>(null);

  useEffect(() => {
    const guard = createAuthCacheGuard(queryClient, {
      initialIdentity: currentSessionRef.current,
    });
    cacheGuardRef.current = guard;
    return () => {
      guard.dispose();
      if (cacheGuardRef.current === guard) cacheGuardRef.current = null;
    };
  }, [queryClient]);

  useEffect(() => {
    void cacheGuardRef.current?.transitionIdentity(state.session);
  }, [state.session]);

  const navigateAfterAuthChange = useCallback(
    (targetPath: string) => {
      const currentUrl =
        typeof window === "undefined" ? "" : `${window.location.pathname}${window.location.search}`;
      if (targetPath === currentUrl) {
        router.refresh();
      } else {
        router.replace(targetPath);
      }
    },
    [router],
  );

  const buildMutationHeaders = useCallback((): Record<string, string> => {
    return {
      "content-type": "application/json",
      accept: "application/json",
      ...(csrfToken ? { "x-csrf-token": csrfToken } : {}),
    };
  }, [csrfToken]);

  const applyAuthenticatedSession = useCallback(
    async (
      nextSession: PublicSession | null,
      generation: number,
    ): Promise<PublicSession | null> => {
      if (generation !== requestGenerationRef.current) {
        return null;
      }
      const sanitized = nextSession === null ? null : toPublicSession(nextSession);
      const changed = (await cacheGuardRef.current?.transitionIdentity(sanitized)) ?? false;
      if (changed && resetStoresRef.current !== undefined) {
        for (const reset of resetStoresRef.current) reset();
      }
      if (generation !== requestGenerationRef.current) {
        return null;
      }
      setState((prev) => ({
        status: sanitized === null ? "unauthenticated" : "authenticated",
        session: sanitized,
        error: null,
        syncedProp: prev.syncedProp,
      }));
      return sanitized;
    },
    [],
  );

  const revalidateSession = useCallback(async (): Promise<PublicSession | null> => {
    const generation = ++requestGenerationRef.current;

    try {
      if (revalidateAction !== undefined) {
        const next = await revalidateAction();
        return await applyAuthenticatedSession(next, generation);
      }

      if (sessionEndpoint === undefined) {
        return currentSessionRef.current;
      }

      const response = await fetch(sessionEndpoint, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { accept: "application/json" },
      });

      if (generation !== requestGenerationRef.current) return null;

      if (response.status === 401) {
        return await applyAuthenticatedSession(null, generation);
      }

      if (!response.ok) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "The authentication service is temporarily unavailable. Please try again.",
        }));
        return null;
      }

      const body: unknown = await response.json();
      const parsed = parsePublicSessionEnvelope(body);
      return await applyAuthenticatedSession(parsed, generation);
    } catch {
      if (generation === requestGenerationRef.current) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "The authentication service is temporarily unavailable. Please try again.",
        }));
      }
      return null;
    }
  }, [applyAuthenticatedSession, revalidateAction, sessionEndpoint]);

  const refreshSession = useCallback(async (): Promise<PublicSession | null> => {
    const generation = ++requestGenerationRef.current;

    try {
      if (refreshAction !== undefined) {
        const refreshed = await refreshAction();
        return await applyAuthenticatedSession(refreshed, generation);
      }

      if (refreshEndpoint === undefined) {
        return null;
      }

      const response = await fetch(refreshEndpoint, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: buildMutationHeaders(),
        body: "{}",
      });

      if (generation !== requestGenerationRef.current) return null;

      if (response.status === 401 || response.status === 403) {
        return await applyAuthenticatedSession(null, generation);
      }

      if (!response.ok) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "The authentication service is temporarily unavailable. Please try again.",
        }));
        return null;
      }

      const body: unknown = await response.json();
      const parsed = parsePublicSessionEnvelope(body);
      return await applyAuthenticatedSession(parsed, generation);
    } catch {
      if (generation === requestGenerationRef.current) {
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "The authentication service is temporarily unavailable. Please try again.",
        }));
      }
      return null;
    }
  }, [applyAuthenticatedSession, buildMutationHeaders, refreshAction, refreshEndpoint]);

  const login = useCallback(
    async (input: ClientLoginRequest): Promise<LoginOperationResult> => {
      const generation = ++requestGenerationRef.current;

      if (loginAction !== undefined) {
        const result = await loginAction(input);
        if (result.status === "authenticated") {
          await applyAuthenticatedSession(result.session, generation);
          if (navigateOnAuthChange) {
            navigateAfterAuthChange(sanitizeRedirectPath(result.redirectTo));
          }
        }
        return result;
      }

      if (loginEndpoint === undefined) {
        return {
          status: "failed",
          error: new AuthenticationError({ kind: "invalid-configuration" }).toJSON(),
        };
      }

      try {
        const response = await fetch(loginEndpoint, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: buildMutationHeaders(),
          body: JSON.stringify(input),
        });

        const payload: unknown = await response.json().catch(() => null);
        if (
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "status" in payload &&
          (payload as { readonly status: unknown }).status === "authenticated" &&
          "session" in payload
        ) {
          const parsedSession = parsePublicSessionEnvelope(payload);
          if (parsedSession !== null) {
            await applyAuthenticatedSession(parsedSession, generation);
            const rawRedirect =
              "redirectTo" in payload && typeof payload.redirectTo === "string"
                ? payload.redirectTo
                : input.returnTo;
            const redirectTo = sanitizeRedirectPath(rawRedirect);
            if (navigateOnAuthChange) {
              navigateAfterAuthChange(redirectTo);
            }
            return {
              status: "authenticated",
              session: parsedSession,
              redirectTo,
            };
          }
        }

        const fallbackError = new AuthenticationError({
          kind: response.status >= 500 ? "unavailable" : "invalid-credentials",
        }).toJSON();

        return {
          status: "failed",
          error: extractServerAuthError(payload, fallbackError),
        };
      } catch {
        return {
          status: "failed",
          error: new AuthenticationError({ kind: "unavailable" }).toJSON(),
        };
      }
    },
    [
      applyAuthenticatedSession,
      buildMutationHeaders,
      loginAction,
      loginEndpoint,
      navigateAfterAuthChange,
      navigateOnAuthChange,
    ],
  );

  const logout = useCallback(
    async (options?: ClientLogoutOptions): Promise<LogoutOperationResult> => {
      // Advance generation and clear private query/store state IMMEDIATELY before awaiting network I/O
      // so in-flight user queries are cancelled right away and cannot repopulate cache.
      requestGenerationRef.current += 1;
      await cacheGuardRef.current?.transitionIdentity(null);
      await clearPrivateQueryCache(queryClient, resetStoresRef.current);
      setState((prev) => ({
        status: "unauthenticated",
        session: null,
        error: null,
        syncedProp: prev.syncedProp,
      }));

      const fallbackRedirect = sanitizeRedirectPath(options?.redirectTo, {
        allowLoginPaths: true,
      });

      try {
        if (logoutAction !== undefined) {
          const result = await logoutAction(options);
          const target = sanitizeRedirectPath(result.redirectTo, {
            fallback: fallbackRedirect,
            allowLoginPaths: true,
          });
          if (navigateOnAuthChange) {
            navigateAfterAuthChange(target);
          }
          return { ...result, redirectTo: target };
        }

        if (logoutEndpoint === undefined) {
          if (navigateOnAuthChange) {
            navigateAfterAuthChange(fallbackRedirect);
          }
          return {
            localCleared: true,
            remoteRevoked: false,
            revocationStatus: "not-supported",
            redirectTo: fallbackRedirect,
          };
        }

        const response = await fetch(logoutEndpoint, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: buildMutationHeaders(),
          body: JSON.stringify({ redirectTo: fallbackRedirect }),
        });

        const payload: unknown = await response.json().catch(() => null);
        const remoteRevoked =
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "remoteRevoked" in payload &&
          payload.remoteRevoked === true;
        const revocationStatus =
          response.ok &&
          typeof payload === "object" &&
          payload !== null &&
          "revocationStatus" in payload &&
          (payload.revocationStatus === "revoked" ||
            payload.revocationStatus === "not-supported" ||
            payload.revocationStatus === "no-session" ||
            payload.revocationStatus === "backend-failed")
            ? payload.revocationStatus
            : "backend-failed";

        if (navigateOnAuthChange) {
          navigateAfterAuthChange(fallbackRedirect);
        }

        return {
          localCleared: true,
          remoteRevoked,
          revocationStatus,
          redirectTo: fallbackRedirect,
        };
      } catch {
        if (navigateOnAuthChange) {
          navigateAfterAuthChange(fallbackRedirect);
        }
        return {
          localCleared: true,
          remoteRevoked: false,
          revocationStatus: "backend-failed",
          redirectTo: fallbackRedirect,
        };
      }
    },
    [
      buildMutationHeaders,
      logoutAction,
      logoutEndpoint,
      navigateAfterAuthChange,
      navigateOnAuthChange,
      queryClient,
    ],
  );

  // Initial async bootstrap when mounted without server-provided `initialSession` or when server signalled refresh.
  const didBootstrapRef = useRef(false);
  useEffect(() => {
    if (didBootstrapRef.current) return;
    didBootstrapRef.current = true;

    if (needsInitialRefresh && (refreshEndpoint !== undefined || refreshAction !== undefined)) {
      queueMicrotask(() => {
        void refreshSession();
      });
      return;
    }
    if (initialSession === undefined && initialError == null && hasSessionSource) {
      queueMicrotask(() => {
        void revalidateSession();
      });
    }
  }, [
    hasSessionSource,
    initialError,
    initialSession,
    needsInitialRefresh,
    refreshAction,
    refreshEndpoint,
    refreshSession,
    revalidateSession,
  ]);

  const contextValue = useMemo<AuthContextValue>(() => {
    const user = state.session?.user ?? null;
    return {
      status: state.status,
      session: state.session,
      user,
      roles: user?.roles ?? EMPTY_LIST,
      permissions: user?.permissions ?? EMPTY_LIST,
      isAuthenticated: state.status === "authenticated" && state.session !== null,
      isLoading: state.status === "loading",
      error: state.error,
      login,
      logout,
      refreshSession,
      revalidateSession,
    };
  }, [login, logout, refreshSession, revalidateSession, state]);

  return <AuthContext value={contextValue}>{children}</AuthContext>;
}
