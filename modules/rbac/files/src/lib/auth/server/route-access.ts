import "server-only";

import { redirect } from "next/navigation";

import { AuthenticationError, isAuthenticationError } from "../errors";
import type { AccessPolicy } from "../permissions";
import { evaluateAccessPolicy } from "../permissions";
import { sanitizeRedirectPath } from "../redirects";
import type { PublicSession } from "../types";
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

// The optional `src/proxy.ts` preliminary evaluator lives in `./proxy` so the Proxy stays light.
export { type AuthProxyConfig, type AuthProxyDecision, evaluateAuthProxyRequest } from "./proxy";
