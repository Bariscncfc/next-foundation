// Behavioral validation of access/refresh token lifecycle, single-flight concurrency
// coordination, cross-session isolation, cancellation, logout tombstones, and P6 HTTP
// client integration (safe-only replay, no recursive refresh, no 403 refresh, redirect safety).
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createCookieJar, importSource, loadPackages } from "./auth-harness.mjs";

const TEST_SECRET = "abcdef0123456789abcdef0123456789abcdef0123456789";

const [
  errorsMod,
  codecMod,
  cookiesMod,
  refreshMod,
  restAdapterMod,
  sessionMod,
  authApiMod,
  httpClientMod,
  packages,
] = await Promise.all([
  importSource("lib/auth/errors.ts"),
  importSource("lib/auth/server/session-codec.ts"),
  importSource("lib/auth/server/cookies.ts"),
  importSource("lib/auth/server/refresh.ts"),
  importSource("lib/auth/adapters/rest-adapter.ts"),
  importSource("lib/auth/server/session.ts"),
  importSource("lib/auth/server/api.ts"),
  importSource("lib/api/http-client.ts"),
  loadPackages(),
]);

const { AuthenticationError, isAuthenticationError } = errorsMod;
const { sealSessionCookie, unsealSessionCookie } = codecMod;
const { readSessionCookieValue } = cookiesMod;
const { createRefreshCoordinator } = refreshMod;
const { createRestAuthAdapter } = restAdapterMod;
const { createAuthService } = sessionMod;
const { createNextAuthenticatedApi } = authApiMod;
const { createHttpClient } = httpClientMod;
const { nextHeaders } = packages;

function buildSession(id, accessToken, refreshToken) {
  const now = Date.now();
  return {
    id,
    user: {
      id: `user_for_${id}`,
      email: `${id}@example.com`,
      roles: ["member"],
      permissions: ["notes:read"],
    },
    issuedAt: new Date(now - 10_000).toISOString(),
    expiresAt: new Date(now + 3_600_000).toISOString(),
    credentials: {
      accessToken,
      refreshToken,
      accessTokenExpiresAt: new Date(now + 600_000).toISOString(),
      refreshTokenExpiresAt: new Date(now + 3_600_000).toISOString(),
    },
  };
}

function buildAuthResult(userId, accessToken, refreshToken) {
  const now = Date.now();
  return {
    user: {
      id: userId,
      email: `${userId}@example.com`,
      roles: ["member"],
      permissions: ["notes:read"],
    },
    expiresAt: new Date(now + 3_600_000).toISOString(),
    accessToken,
    refreshToken,
    accessTokenExpiresAt: new Date(now + 600_000).toISOString(),
    refreshTokenExpiresAt: new Date(now + 3_600_000).toISOString(),
  };
}

describe("single-flight refresh coordinator", () => {
  test("coalesces simultaneous refreshes for the same session into a single adapter call and cleans up state", async () => {
    let refreshCalls = 0;
    const adapter = {
      name: "mock",
      capabilities: { refresh: true, revoke: false, sessionMode: "token" },
      async login() {
        throw new Error("unused");
      },
      async getSession() {
        return { status: "unauthenticated" };
      },
      async refresh() {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return buildAuthResult(
          "user_for_sess_same_000001",
          `rotated_at_${refreshCalls}`,
          `rotated_rt_${refreshCalls}`,
        );
      },
    };

    const coordinator = createRefreshCoordinator();
    const session = buildSession("sess_same_000001", "at_0", "rt_0");

    const results = await Promise.all(
      Array.from({ length: 6 }, () => coordinator.refresh({ adapter, session })),
    );

    assert.equal(refreshCalls, 1);
    assert.equal(coordinator.activeCount, 0);
    for (const rotated of results) {
      assert.equal(rotated.credentials.accessToken, "rotated_at_1");
      assert.equal(rotated.credentials.refreshToken, "rotated_rt_1");
    }
  });

  test("isolates refresh operations across distinct user sessions so credentials never cross-pollinate", async () => {
    const seen = [];
    const adapter = {
      name: "mock",
      capabilities: { refresh: true, revoke: false, sessionMode: "token" },
      async login() {
        throw new Error("unused");
      },
      async getSession() {
        return { status: "unauthenticated" };
      },
      async refresh({ refreshToken }) {
        seen.push(refreshToken);
        await new Promise((resolve) => setTimeout(resolve, 20));
        return buildAuthResult(
          `user_${refreshToken}`,
          `at_from_${refreshToken}`,
          `rt_from_${refreshToken}`,
        );
      },
    };

    const coordinator = createRefreshCoordinator();
    const sessionA = buildSession("alice_session_0001", "at_a", "rt_alice");
    const sessionB = buildSession("bob_session_000001", "at_b", "rt_bob");

    const [resA1, resB1, resA2, resB2] = await Promise.all([
      coordinator.refresh({ adapter, session: sessionA }),
      coordinator.refresh({ adapter, session: sessionB }),
      coordinator.refresh({ adapter, session: sessionA }),
      coordinator.refresh({ adapter, session: sessionB }),
    ]);

    assert.equal(seen.length, 2);
    assert.equal(resA1.id, "alice_session_0001");
    assert.equal(resA1.credentials.accessToken, "at_from_rt_alice");
    assert.equal(resA2.credentials.accessToken, "at_from_rt_alice");
    assert.equal(resB1.id, "bob_session_000001");
    assert.equal(resB1.credentials.accessToken, "at_from_rt_bob");
    assert.equal(resB2.credentials.accessToken, "at_from_rt_bob");
    assert.equal(coordinator.activeCount, 0);
  });

  test("cancelling one waiter detaches only that caller while remaining waiters succeed; cancelling all aborts upstream", async () => {
    let upstreamAborted = false;
    const adapter = {
      name: "mock",
      capabilities: { refresh: true, revoke: false, sessionMode: "token" },
      async login() {
        throw new Error("unused");
      },
      async getSession() {
        return { status: "unauthenticated" };
      },
      async refresh({ signal }) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 40);
          signal?.addEventListener(
            "abort",
            () => {
              upstreamAborted = true;
              clearTimeout(timer);
              reject(new AuthenticationError({ kind: "cancelled" }));
            },
            { once: true },
          );
        });
        return buildAuthResult("u_cancel", "at_ok", "rt_ok");
      },
    };

    const coordinator = createRefreshCoordinator();
    const session = buildSession("sess_cancel_0001", "at_0", "rt_0");

    // Partial cancellation: caller 1 aborts, caller 2 still gets the refreshed session.
    const abortOne = new AbortController();
    const p1 = coordinator.refresh({ adapter, session, signal: abortOne.signal });
    const p2 = coordinator.refresh({ adapter, session });
    setTimeout(() => abortOne.abort(), 5);

    await assert.rejects(p1, (err) => isAuthenticationError(err) && err.kind === "cancelled");
    const survived = await p2;
    assert.equal(survived.credentials.accessToken, "at_ok");
    assert.equal(upstreamAborted, false);

    // Full cancellation: sole caller aborts -> upstream signal aborts.
    const abortAll = new AbortController();
    const pSole = coordinator.refresh({
      adapter,
      session: buildSession("sess_cancel_all_1", "at_0", "rt_0"),
      signal: abortAll.signal,
    });
    setTimeout(() => abortAll.abort(), 5);
    await assert.rejects(pSole, (err) => isAuthenticationError(err) && err.kind === "cancelled");
    assert.equal(upstreamAborted, true);
    assert.equal(coordinator.activeCount, 0);
  });

  test("bounds waiter queues and rejects stale refresh results when a session logs out mid-flight", async () => {
    const adapter = {
      name: "mock",
      capabilities: { refresh: true, revoke: false, sessionMode: "token" },
      async login() {
        throw new Error("unused");
      },
      async getSession() {
        return { status: "unauthenticated" };
      },
      async refresh() {
        await new Promise((resolve) => setTimeout(resolve, 35));
        return buildAuthResult("u_race", "at_stale", "rt_stale");
      },
    };

    const coordinator = createRefreshCoordinator({ maxWaitersPerSession: 2 });
    const session = buildSession("sess_logout_race_1", "at_0", "rt_0");

    const w1 = coordinator.refresh({ adapter, session });
    const w2 = coordinator.refresh({ adapter, session });
    // 3rd waiter exceeds maxWaitersPerSession=2
    await assert.rejects(
      () => coordinator.refresh({ adapter, session }),
      (err) => isAuthenticationError(err) && err.kind === "unavailable",
    );

    // User logs out while refresh is in flight -> tombstones session ID
    coordinator.invalidateSession("sess_logout_race_1");

    await assert.rejects(w1, (err) => isAuthenticationError(err) && err.kind === "unauthenticated");
    await assert.rejects(w2, (err) => isAuthenticationError(err) && err.kind === "unauthenticated");
    assert.equal(coordinator.activeCount, 0);
  });
});

describe("authenticated P6 HTTP client integration and refresh replay rules", () => {
  function setupEnvironment(handler, { canPersistCookies = true } = {}) {
    const baseClient = createHttpClient({
      baseUrl: "https://api.example.com/v1",
      fetch: handler,
    });
    const adapter = createRestAuthAdapter({
      client: baseClient,
      endpoints: {
        login: "/auth/login",
        refresh: "/auth/refresh",
        logout: "/auth/logout",
      },
    });
    const service = createAuthService({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
    });

    const initial = buildSession("sess_http_0000001", "at_expired", "rt_initial");
    const jar = createCookieJar({
      readOnly: !canPersistCookies,
      initial: {
        "__Host-nf_session": sealSessionCookie(initial, TEST_SECRET, "__Host-nf_session"),
      },
    });
    nextHeaders.__setNextRequestContext({ cookieJar: jar });

    const authApi = importSource("lib/auth/server/api.ts").then(
      ({ createAuthenticatedApiClient }) =>
        createAuthenticatedApiClient({
          baseUrl: "https://api.example.com/v1",
          fetch: handler,
          getSession: async (signal) => {
            const lookup = await service.readInternalSession(jar, {
              signal,
              verifyWithBackend: false,
            });
            return lookup.status === "authenticated" ? lookup.session : null;
          },
          refreshSession: canPersistCookies
            ? async (_stale, signal) => service.refreshInternal({ cookies: jar, signal })
            : undefined,
        }),
    );

    return { baseClient, adapter, service, jar, authApi, createNextAuthenticatedApi };
  }

  test("rotates refresh token once on 401 and replays eligible GET request at most once", async () => {
    const usedRefreshTokens = new Set();
    let refreshCalls = 0;
    let resourceCalls = 0;

    const env = setupEnvironment(async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init.headers);
      assert.equal(init.redirect, "error");

      if (url.pathname === "/v1/auth/refresh") {
        refreshCalls += 1;
        const body = JSON.parse(String(init.body));
        if (usedRefreshTokens.has(body.refreshToken)) {
          return new Response(JSON.stringify({ code: "refresh_reused" }), { status: 401 });
        }
        usedRefreshTokens.add(body.refreshToken);
        return new Response(
          JSON.stringify({
            sessionId: "sess_http_0000001",
            user: {
              id: "user_for_sess_http",
              email: "sess_http@example.com",
              roles: ["member"],
              permissions: ["notes:read"],
            },
            accessToken: "at_fresh_1",
            refreshToken: "rt_rotated_1",
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }

      if (url.pathname === "/v1/notes") {
        resourceCalls += 1;
        if (headers.get("authorization") !== "Bearer at_fresh_1") {
          return new Response(JSON.stringify({ code: "token_expired" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ items: ["note-1", "note-2"] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response(null, { status: 404 });
    });

    const authApi = await env.authApi;

    // Fire 3 concurrent GETs with an expired access token: coalesced into 1 refresh + 1 replay each!
    const [r1, r2, r3] = await Promise.all([
      authApi.get("/notes"),
      authApi.get("/notes"),
      authApi.get("/notes"),
    ]);

    assert.deepEqual(r1, { items: ["note-1", "note-2"] });
    assert.deepEqual(r2, { items: ["note-1", "note-2"] });
    assert.deepEqual(r3, { items: ["note-1", "note-2"] });
    assert.equal(refreshCalls, 1);
    assert.equal(resourceCalls, 6); // 3 initial 401s + 3 single replays

    // Cookie in jar holds the rotated refresh token
    const persisted = unsealSessionCookie(
      readSessionCookieValue(env.jar, env.service.cookieConfig),
      TEST_SECRET,
      "__Host-nf_session",
    );
    assert.equal(persisted.credentials.refreshToken, "rt_rotated_1");
  });

  test("never refreshes on HTTP 403, never refreshes auth endpoints recursively, and caps replay at 1 attempt", async () => {
    let refreshCalls = 0;
    let stillUnauthorizedCalls = 0;

    const env = setupEnvironment(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            sessionId: "sess_http_0000001",
            user: { id: "u1", roles: [], permissions: [] },
            accessToken: "at_still_rejected",
            refreshToken: "rt_next",
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.pathname === "/v1/forbidden-resource") {
        return new Response(JSON.stringify({ code: "forbidden" }), {
          status: 403,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.pathname === "/v1/auth/login") {
        return new Response(JSON.stringify({ code: "bad_creds" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.pathname === "/v1/always-401") {
        stillUnauthorizedCalls += 1;
        return new Response(JSON.stringify({ code: "revoked" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });

    const authApi = await env.authApi;

    // 1. 403 Forbidden -> zero refresh calls
    await assert.rejects(
      () => authApi.get("/forbidden-resource"),
      (err) => err.status === 403,
    );
    assert.equal(refreshCalls, 0);

    // 2. /auth/login returning 401 -> zero refresh calls
    await assert.rejects(
      () => authApi.get("/auth/login"),
      (err) => err.status === 401,
    );
    assert.equal(refreshCalls, 0);

    // 3. Endpoint still returning 401 after refresh -> stops after 1 replay (2 resource calls total)
    await assert.rejects(
      () => authApi.get("/always-401"),
      (err) => err.status === 401,
    );
    assert.equal(refreshCalls, 1);
    assert.equal(stillUnauthorizedCalls, 2);
  });

  test("never automatically replays unsafe mutations unless explicitly opted in with an Idempotency-Key", async () => {
    let refreshCalls = 0;
    let postCalls = 0;

    const env = setupEnvironment(async (input, init) => {
      const url = new URL(String(input));
      const headers = new Headers(init.headers);
      if (url.pathname === "/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            sessionId: "sess_http_0000001",
            user: { id: "u1", roles: [], permissions: [] },
            accessToken: "at_fresh",
            refreshToken: "rt_fresh",
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.pathname === "/v1/payments") {
        postCalls += 1;
        if (headers.get("authorization") !== "Bearer at_fresh") {
          return new Response(JSON.stringify({ code: "expired" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ charged: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });

    const authApi = await env.authApi;

    // Default POST: NO refresh replay on 401!
    await assert.rejects(
      () => authApi.post("/payments", { json: { amount: 100 } }),
      (err) => err.status === 401,
    );
    assert.equal(postCalls, 1);
    assert.equal(refreshCalls, 0);

    // Even allowAuthReplay: true WITHOUT Idempotency-Key is refused for POST!
    await assert.rejects(
      () => authApi.post("/payments", { json: { amount: 100 }, allowAuthReplay: true }),
      (err) => err.status === 401,
    );
    assert.equal(postCalls, 2);
    assert.equal(refreshCalls, 0);

    // Explicit allowAuthReplay: true + Idempotency-Key allows exactly 1 safe replay after refresh.
    const payment = await authApi.post("/payments", {
      json: { amount: 100 },
      allowAuthReplay: true,
      headers: { "Idempotency-Key": "idem_pay_001" },
    });
    assert.deepEqual(payment, { charged: true });
    assert.equal(refreshCalls, 1);
    assert.equal(postCalls, 4); // 2 earlier + 1 initial 401 + 1 idempotent replay
  });

  test("distinguishes rejected refresh credentials (clears cookie) from temporary refresh network/5xx errors (preserves cookie)", async () => {
    let refreshStatus = 503;
    const env = setupEnvironment(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/auth/refresh") {
        return new Response(JSON.stringify({ code: "outage_or_revoked" }), {
          status: refreshStatus,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });

    // 1. Temporary 503 during refresh -> cookie is preserved so user isn't logged out by a blip!
    await assert.rejects(
      () => env.service.refresh({ cookies: env.jar }),
      (err) => isAuthenticationError(err) && err.kind === "unavailable" && err.retryable === true,
    );
    assert.ok(readSessionCookieValue(env.jar, env.service.cookieConfig));

    // 2. Rejected refresh token (401) -> cookie IS cleared immediately!
    refreshStatus = 401;
    await assert.rejects(
      () => env.service.refresh({ cookies: env.jar }),
      (err) =>
        isAuthenticationError(err) &&
        (err.kind === "refresh-rejected" || err.kind === "unauthenticated"),
    );
    assert.equal(readSessionCookieValue(env.jar, env.service.cookieConfig), undefined);
  });

  test("read-only Server Component client (canPersistCookies: false) never attempts to mutate cookies on 401", async () => {
    let refreshCalls = 0;
    const env = setupEnvironment(
      async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/v1/auth/refresh") refreshCalls += 1;
        return new Response(JSON.stringify({ code: "expired" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      },
      { canPersistCookies: false },
    );

    const authApi = await env.authApi;
    await assert.rejects(
      () => authApi.get("/notes"),
      (err) => err.status === 401,
    );
    assert.equal(refreshCalls, 0);
  });

  test("blocks credential forwarding across HTTP redirects (redirect: error)", async () => {
    const env = setupEnvironment(async () =>
      Promise.reject(new TypeError("redirect mode is set to error")),
    );
    const authApi = await env.authApi;

    await assert.rejects(
      () => authApi.get("/redirecting-endpoint"),
      (err) => err.kind === "network",
    );
  });
});
