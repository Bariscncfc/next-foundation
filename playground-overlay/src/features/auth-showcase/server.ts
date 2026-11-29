import "server-only";

import { cookies } from "next/headers";

import { createRestAuthAdapter } from "@/lib/auth/adapters/rest-adapter";
import { createAuthenticatedApiClient } from "@/lib/auth/server/api";
import { createServerAuthorization } from "@/lib/auth/server/authorization";
import { resolveAuthCookieConfig } from "@/lib/auth/server/cookies";
import { createAuthService, createNextAuthRuntime } from "@/lib/auth/server/session";

import {
  DEMO_ACCOUNTS,
  expireActiveAccessTokensInFixture,
  expireAllSessionsInFixture,
  fixtureBackendFetch,
  getFixtureDiagnostics,
  setFixtureOutageMode,
} from "./api/fixture-backend.server";

// Playground-only demonstration key (never used in templates/base or standalone apps).
const PLAYGROUND_DEMO_SECRET = "playground-only-demo-secret-do-not-use-in-prod-01";
const PLAYGROUND_BACKEND_BASE_URL = "https://auth-fixture.playground.local/v1";

const playgroundAdapter = createRestAuthAdapter({
  baseUrl: PLAYGROUND_BACKEND_BASE_URL,
  fetch: fixtureBackendFetch,
  sessionMode: "token",
});

// Separate cookie names for the playground showcase so local developer experiments never collide.
export const playgroundCookieConfig = resolveAuthCookieConfig({
  // Use Secure `__Host-` in production HTTPS, standard HttpOnly host-only cookies on local HTTP (`next start` / `next dev`).
  isProduction: false,
  sessionCookieName: "nf_playground_session",
  csrfCookieName: "nf_playground_csrf",
});

export const playgroundAuthService = createAuthService({
  adapter: playgroundAdapter,
  strategy: "token",
  secret: PLAYGROUND_DEMO_SECRET,
  cookieConfig: playgroundCookieConfig,
  isProduction: false,
  loginPath: "/showcase/auth/login",
  defaultPostLoginRedirect: "/showcase/auth",
  defaultPostLogoutRedirect: "/showcase/auth",
});

export const playgroundAuthRuntime = createNextAuthRuntime({
  adapter: playgroundAdapter,
  strategy: "token",
  secret: PLAYGROUND_DEMO_SECRET,
  cookieConfig: playgroundCookieConfig,
  isProduction: false,
  loginPath: "/showcase/auth/login",
  defaultPostLoginRedirect: "/showcase/auth",
  defaultPostLogoutRedirect: "/showcase/auth",
  refreshCoordinator: playgroundAuthService.refreshCoordinator,
});

export const playgroundAuthorization = createServerAuthorization({
  getSession: playgroundAuthRuntime.getSession,
  requireSession: playgroundAuthRuntime.requireSession,
});

/**
 * Mutable authenticated API client for Route Handlers & Server Actions in the playground:
 * automatically refreshes an expired access token once via single-flight coordination, persists
 * the rotated encrypted `HttpOnly` cookie, and replays safe `GET` requests at most once.
 */
export const playgroundMutableApi = createAuthenticatedApiClient({
  baseUrl: PLAYGROUND_BACKEND_BASE_URL,
  fetch: fixtureBackendFetch,
  getSession: async (signal) => {
    const cookieStore = await cookies();
    const lookup = await playgroundAuthService.readInternalSession(cookieStore, {
      signal,
      verifyWithBackend: false,
    });
    if (lookup.status === "authenticated") return lookup.session;
    if (lookup.status === "expired" && lookup.staleSession !== undefined) {
      return playgroundAuthService.refreshInternal({ cookies: cookieStore, signal });
    }
    return null;
  },
  refreshSession: async (_stale, signal) => {
    const cookieStore = await cookies();
    return playgroundAuthService.refreshInternal({ cookies: cookieStore, signal });
  },
});

export {
  DEMO_ACCOUNTS,
  expireActiveAccessTokensInFixture,
  expireAllSessionsInFixture,
  fixtureBackendFetch,
  getFixtureDiagnostics,
  setFixtureOutageMode,
};
