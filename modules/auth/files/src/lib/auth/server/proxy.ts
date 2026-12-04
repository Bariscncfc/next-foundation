import "server-only";

// Lightweight preliminary evaluator for `src/proxy.ts`. Kept apart from `session.ts` so the Proxy
// does not load the session service, backend adapter, or request APIs.
import { buildLoginRedirectUrl, sanitizeRedirectPath } from "../redirects";
import type { CookieReader, ResolvedAuthCookieConfig } from "./cookies";
import { readSessionCookieValue } from "./cookies";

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
 *
 * Paths in `config` and `request.pathname` are compared as given. With locale-prefixed routing,
 * pass the pathname without its locale prefix and the full localized path as `returnTo`, then
 * localize the returned destination.
 */
export function evaluateAuthProxyRequest(
  request: {
    readonly pathname: string;
    readonly search?: string;
    readonly cookies: CookieReader;
    /** Path to return to after sign-in. Defaults to `pathname` plus `search`. */
    readonly returnTo?: string;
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
    const returnTo = request.returnTo ?? `${pathname}${request.search ?? ""}`;
    return {
      action: "redirect",
      destination: buildLoginRedirectUrl(loginPath, returnTo),
    };
  }

  return { action: "next" };
}
