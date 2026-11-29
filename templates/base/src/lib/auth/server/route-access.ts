import "server-only";

import { redirect } from "next/navigation";

import { AuthenticationError, isAuthenticationError } from "../errors";
import type { AccessPolicy } from "../permissions";
import { evaluateAccessPolicy } from "../permissions";
import { buildLoginRedirectUrl, sanitizeRedirectPath } from "../redirects";
import type { PublicSession } from "../types";
import type { CookieReader, ResolvedAuthCookieConfig } from "./cookies";
import { readSessionCookieValue } from "./cookies";
import type { HeaderLookup } from "./csrf";
import { verifyCsrfRequest } from "./csrf";
import { getSession, requireSession } from "./session";

export type PageAuthorizationOutcome =
  | { readonly status: "authorized"; readonly session: PublicSession }
  | { readonly status: "forbidden"; readonly session: PublicSession };

/**
 * Server Component guard for guest-only routes (`/login`, `/signin`).
 * Redirects already-authenticated visitors to `returnTo` (validated) or `authenticatedRedirect`.
 */
export async function protectGuestRoute(
  options: {
    readonly returnTo?: string | null;
    readonly authenticatedRedirect?: string;
    readonly loginPath?: string;
    readonly sessionLoader?: () => Promise<PublicSession | null>;
  } = {},
): Promise<void> {
  const loadSession = options.sessionLoader ?? getSession;
  let session: PublicSession | null = null;
  try {
    session = await loadSession();
  } catch {
    // Temporary backend outage on `/login` should still allow rendering the login screen.
    session = null;
  }

  if (session !== null) {
    const destination = sanitizeRedirectPath(options.returnTo, {
      fallback: options.authenticatedRedirect ?? "/",
      disallowedPaths: options.loginPath === undefined ? [] : [options.loginPath],
    });
    redirect(destination);
  }
}

/**
 * Server Component guard for permission- or role-restricted pages.
 *
 * - Unauthenticated visitors are redirected to `loginPath` with a validated `returnTo`.
 * - Authenticated visitors lacking the required policy receive `{ status: "forbidden" }` so the
 *   page can render `<ForbiddenState />` cleanly without a redirect loop.
 */
export async function protectAuthorizedPage(
  policy: AccessPolicy,
  options: {
    readonly returnTo?: string;
    readonly loginPath?: string;
    readonly sessionRequirement?: (opts: {
      readonly returnTo?: string;
      readonly loginPath?: string;
    }) => Promise<PublicSession>;
  } = {},
): Promise<PageAuthorizationOutcome> {
  const ensureSession = options.sessionRequirement ?? requireSession;
  const session = await ensureSession({
    returnTo: options.returnTo,
    loginPath: options.loginPath,
  });

  const allowed = evaluateAccessPolicy(session.user, {
    ...policy,
    requireAuth: true,
  });

  if (!allowed) {
    return { status: "forbidden", session };
  }

  return { status: "authorized", session };
}

/**
 * Converts an `AuthenticationError` into a safe JSON `Response` with `Cache-Control: no-store`
 * for Next.js Route Handlers. Never exposes stack traces or internal causes.
 */
export function authErrorToResponse(error: unknown): Response {
  const normalized = isAuthenticationError(error)
    ? error
    : new AuthenticationError({ kind: "unexpected", cause: error });

  return Response.json(
    { error: normalized.toJSON() },
    {
      status: normalized.status,
      headers: {
        "cache-control": "private, no-store, max-age=0",
      },
    },
  );
}

/**
 * Authorizes a Route Handler request on the server, optionally enforcing CSRF checks for
 * state-changing HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`).
 */
export async function authorizeRouteHandler(options: {
  readonly request: { readonly method: string; readonly headers: HeaderLookup };
  readonly policy?: AccessPolicy;
  readonly trustedOrigins?: readonly string[];
  readonly trustProxy?: boolean;
  readonly isProduction?: boolean;
  readonly sessionLoader?: () => Promise<PublicSession | null>;
}): Promise<PublicSession> {
  const method = options.request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    verifyCsrfRequest({
      method,
      headers: options.request.headers,
      trustedOrigins: options.trustedOrigins,
      trustProxy: options.trustProxy,
      isProduction: options.isProduction,
    });
  }

  const loadSession = options.sessionLoader ?? getSession;
  const session = await loadSession();
  if (session === null) {
    throw new AuthenticationError({ kind: "unauthenticated" });
  }

  if (options.policy !== undefined) {
    const allowed = evaluateAccessPolicy(session.user, {
      ...options.policy,
      requireAuth: true,
    });
    if (!allowed) {
      throw new AuthenticationError({ kind: "unauthorized" });
    }
  }

  return session;
}

// ---------------------------------------------------------------------------------------------
// Optional lightweight Next.js 16 `proxy.ts` preliminary route evaluator
// ---------------------------------------------------------------------------------------------

export interface AuthProxyConfig {
  readonly cookieConfig: ResolvedAuthCookieConfig;
  readonly loginPath?: string;
  readonly defaultAuthenticatedRedirect?: string;
  /** Route prefixes requiring a session cookie to avoid rendering a protected shell first. */
  readonly protectedPrefixes?: readonly string[];
  /** Guest-only route prefixes (for example `["/login"]`). */
  readonly guestOnlyPrefixes?: readonly string[];
}

export type AuthProxyDecision =
  { readonly action: "next" } | { readonly action: "redirect"; readonly destination: string };

const FRAMEWORK_AND_STATIC_PREFIX = /^\/(?:_next\/|api\/|favicon\.ico$|robots\.txt$|sitemap\.xml$)/;
const STATIC_ASSET_EXTENSION = /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|woff2?|ttf)$/i;

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  const cleanPrefix = prefix.replace(/\/+$/, "") || "/";
  if (cleanPrefix === "/") return pathname === "/";
  return pathname === cleanPrefix || pathname.startsWith(`${cleanPrefix}/`);
}

/**
 * Pure preliminary evaluator for an optional `src/proxy.ts`.
 *
 * IMPORTANT SECURITY NOTE:
 * This helper inspects cookie *presence* only and makes zero backend requests. It is strictly an
 * optimistic UX redirect optimization: every protected Server Component, Server Action, and Route
 * Handler MUST still call `requireSession()` / `requirePermission()` near data access.
 */
export function evaluateAuthProxyRequest(
  request: {
    readonly pathname: string;
    readonly search?: string;
    readonly cookies: CookieReader;
  },
  config: AuthProxyConfig,
): AuthProxyDecision {
  const { pathname } = request;
  if (FRAMEWORK_AND_STATIC_PREFIX.test(pathname) || STATIC_ASSET_EXTENSION.test(pathname)) {
    return { action: "next" };
  }

  const loginPath = config.loginPath ?? "/login";
  const hasCookie = readSessionCookieValue(request.cookies, config.cookieConfig) !== undefined;

  const isGuestRoute = (config.guestOnlyPrefixes ?? []).some((prefix) =>
    matchesRoutePrefix(pathname, prefix),
  );
  if (isGuestRoute) {
    if (!hasCookie) return { action: "next" };
    const destination = sanitizeRedirectPath(config.defaultAuthenticatedRedirect ?? "/", {
      fallback: "/",
      disallowedPaths: [loginPath],
    });
    if (destination === pathname) return { action: "next" };
    return { action: "redirect", destination };
  }

  const isProtected = (config.protectedPrefixes ?? []).some((prefix) =>
    matchesRoutePrefix(pathname, prefix),
  );
  if (isProtected && !hasCookie && !matchesRoutePrefix(pathname, loginPath)) {
    const returnTo = `${pathname}${request.search ?? ""}`;
    return {
      action: "redirect",
      destination: buildLoginRedirectUrl(loginPath, returnTo),
    };
  }

  return { action: "next" };
}
