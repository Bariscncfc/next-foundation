// Behavioral validation of authentication contracts, REST adapter, session codecs,
// cookie attributes, login/logout flows, and session retrieval/verification.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createCookieJar, importSource, loadPackages } from "./auth-harness.mjs";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

const [
  typesMod,
  errorsMod,
  cookiesMod,
  codecMod,
  restAdapterMod,
  sessionMod,
  httpClientMod,
  packages,
] = await Promise.all([
  importSource("lib/auth/types.ts"),
  importSource("lib/auth/errors.ts"),
  importSource("lib/auth/server/cookies.ts"),
  importSource("lib/auth/server/session-codec.ts"),
  importSource("lib/auth/adapters/rest-adapter.ts"),
  importSource("lib/auth/server/session.ts"),
  importSource("lib/api/http-client.ts"),
  loadPackages(),
]);

const { toPublicSession } = typesMod;
const { AuthenticationError, isAuthenticationError, isTemporaryAuthError, isUnauthenticatedError } =
  errorsMod;
const {
  clearCsrfCookieValue,
  clearSessionCookieValue,
  readSessionCookieValue,
  resolveAuthCookieConfig,
  writeCsrfCookieValue,
  writeSessionCookieValue,
} = cookiesMod;
const {
  MAX_COOKIE_VALUE_BYTES,
  decodeOpaqueCookieValue,
  encodeOpaqueCookieValue,
  sealSessionCookie,
  unsealSessionCookie,
} = codecMod;
const { createRestAuthAdapter } = restAdapterMod;
const { createAuthService, createNextAuthRuntime } = sessionMod;
const { createHttpClient } = httpClientMod;
const { nextHeaders } = packages;

function sampleSession(overrides = {}) {
  const now = Date.now();
  return {
    id: "sess_alpha_00000001",
    user: {
      id: "user_ada",
      email: "ada@example.com",
      name: "Ada Lovelace",
      roles: ["admin"],
      permissions: ["projects:read", "projects:write"],
      tenantId: "acme",
    },
    issuedAt: new Date(now - 5_000).toISOString(),
    expiresAt: new Date(now + 3_600_000).toISOString(),
    credentials: {
      accessToken: "secret-access-token-xyz",
      refreshToken: "secret-refresh-token-xyz",
      accessTokenExpiresAt: new Date(now + 900_000).toISOString(),
      refreshTokenExpiresAt: new Date(now + 3_600_000).toISOString(),
    },
    ...overrides,
  };
}

describe("cookie attributes and lifecycle", () => {
  test("production cookies enforce __Host- prefix, HttpOnly, Secure, SameSite=Lax, Path=/, and host-only scope", () => {
    const prodConfig = resolveAuthCookieConfig({ isProduction: true });
    assert.equal(prodConfig.sessionCookieName, "__Host-nf_session");
    assert.equal(prodConfig.csrfCookieName, "__Host-nf_csrf");
    assert.equal(prodConfig.secure, true);
    assert.equal(prodConfig.sameSite, "lax");
    assert.equal(prodConfig.path, "/");

    const jar = createCookieJar();
    const expiresIso = new Date(Date.now() + 3_600_000).toISOString();
    writeSessionCookieValue(jar, prodConfig, "opaque-value", expiresIso);
    writeCsrfCookieValue(jar, prodConfig, "csrf-value");

    assert.equal(jar.writes.length, 2);
    const [sessionWrite, csrfWrite] = jar.writes;
    assert.equal(sessionWrite.name, "__Host-nf_session");
    assert.equal(sessionWrite.options.httpOnly, true);
    assert.equal(sessionWrite.options.secure, true);
    assert.equal(sessionWrite.options.sameSite, "lax");
    assert.equal(sessionWrite.options.path, "/");
    assert.equal("domain" in sessionWrite.options, false);
    assert.ok(sessionWrite.options.maxAge > 0);
    assert.ok(sessionWrite.options.expires instanceof Date);

    assert.equal(csrfWrite.name, "__Host-nf_csrf");
    assert.equal(csrfWrite.options.httpOnly, true);
    assert.equal(csrfWrite.options.secure, true);
    assert.equal(csrfWrite.options.sameSite, "lax");
    assert.equal(csrfWrite.options.path, "/");

    assert.equal(readSessionCookieValue(jar, prodConfig), "opaque-value");

    clearSessionCookieValue(jar, prodConfig);
    clearCsrfCookieValue(jar, prodConfig);
    assert.equal(readSessionCookieValue(jar, prodConfig), undefined);
    const deletion = jar.writes.at(-2);
    assert.equal(deletion.value, "");
    assert.equal(deletion.options.maxAge, 0);
    assert.equal(deletion.options.expires.getTime(), 0);
  });

  test("production configuration refuses Secure=false and rejects __Host- cookies without Secure", () => {
    assert.throws(
      () => resolveAuthCookieConfig({ isProduction: true, secure: false }),
      (error) => isAuthenticationError(error) && error.kind === "invalid-configuration",
    );
    assert.throws(
      () =>
        resolveAuthCookieConfig({
          isProduction: false,
          secure: false,
          sessionCookieName: "__Host-custom",
        }),
      (error) => isAuthenticationError(error) && error.kind === "invalid-configuration",
    );
  });

  test("local HTTP development omits __Host- only because Secure=false, while preserving HttpOnly and SameSite=Lax", () => {
    const devConfig = resolveAuthCookieConfig({ isProduction: false });
    assert.equal(devConfig.sessionCookieName, "nf_session");
    assert.equal(devConfig.csrfCookieName, "nf_csrf");
    assert.equal(devConfig.secure, false);
    assert.equal(devConfig.sameSite, "lax");
    assert.equal(devConfig.path, "/");
  });
});

describe("encrypted and signed session codecs", () => {
  test("AES-256-GCM seals and unseals session cookies with cookie-name AAD binding", () => {
    const session = sampleSession();
    const sealed = sealSessionCookie(session, TEST_SECRET, "__Host-nf_session");
    assert.equal(sealed.includes(session.credentials.accessToken), false);
    assert.equal(sealed.includes(session.credentials.refreshToken), false);

    const unsealed = unsealSessionCookie(sealed, TEST_SECRET, "__Host-nf_session");
    assert.ok(unsealed);
    assert.equal(unsealed.id, session.id);
    assert.equal(unsealed.user.id, "user_ada");
    assert.equal(unsealed.credentials?.accessToken, "secret-access-token-xyz");

    // Cookie-substitution attack: swapping cookie names fails GCM AAD authentication.
    assert.equal(unsealSessionCookie(sealed, TEST_SECRET, "__Host-other_cookie"), null);
    // Wrong secret fails decryption cleanly.
    assert.equal(
      unsealSessionCookie(
        sealed,
        "fedcba9876543210fedcba9876543210fedcba9876543210",
        "__Host-nf_session",
      ),
      null,
    );
    // Bit-flipping ciphertext fails GCM tag verification.
    const flipped = `${sealed.slice(0, -2)}${sealed.endsWith("A") ? "B" : "A"}`;
    assert.equal(unsealSessionCookie(flipped, TEST_SECRET, "__Host-nf_session"), null);
  });

  test("oversized session cookies fail closed before browser truncation", () => {
    const huge = sampleSession({
      credentials: { accessToken: "x".repeat(MAX_COOKIE_VALUE_BYTES + 500) },
    });
    assert.throws(
      () => sealSessionCookie(huge, TEST_SECRET, "__Host-nf_session"),
      (error) => isAuthenticationError(error) && error.kind === "session-too-large",
    );
  });

  test("opaque cookie codec verifies HMAC integrity and cookie-name binding when a secret is configured", () => {
    const handle = "opaque_session_handle_12345";
    const signed = encodeOpaqueCookieValue(handle, {
      secret: TEST_SECRET,
      cookieName: "__Host-nf_session",
    });
    assert.equal(
      decodeOpaqueCookieValue(signed, {
        secret: TEST_SECRET,
        cookieName: "__Host-nf_session",
      }),
      handle,
    );
    assert.equal(
      decodeOpaqueCookieValue(`${signed}tampered`, {
        secret: TEST_SECRET,
        cookieName: "__Host-nf_session",
      }),
      null,
    );
    assert.equal(
      decodeOpaqueCookieValue(signed, {
        secret: TEST_SECRET,
        cookieName: "__Host-other_cookie",
      }),
      null,
    );
    assert.equal(
      decodeOpaqueCookieValue(handle, {
        secret: TEST_SECRET,
        cookieName: "__Host-nf_session",
      }),
      null,
    );
  });
});

describe("reference REST adapter and login/logout/session flows", () => {
  function createMockBackendFetch(handler) {
    return createHttpClient({
      baseUrl: "https://auth.example.com/v1",
      fetch: handler,
    });
  }

  test("successful login establishes an encrypted session cookie, rotates session identity, and strips tokens from PublicSession", async () => {
    const http = createMockBackendFetch(async (input, init) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/v1/auth/login");
      assert.equal(init.method, "POST");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      return new Response(
        JSON.stringify({
          sessionId: "backend_session_handle_001",
          user: {
            id: "u_1",
            email: "ada@example.com",
            name: "Ada",
            roles: ["admin"],
            permissions: ["projects:read"],
          },
          accessToken: "at_live_secret",
          refreshToken: "rt_live_secret",
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const adapter = createRestAuthAdapter({ client: http });
    const service = createAuthService({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
      defaultPostLoginRedirect: "/",
    });

    // Pre-populate a prior session cookie to verify session fixation replacement.
    const previous = sampleSession({ id: "prior_guest_session_0001" });
    const jar = createCookieJar({
      initial: {
        "__Host-nf_session": sealSessionCookie(previous, TEST_SECRET, "__Host-nf_session"),
      },
    });

    const outcome = await service.login(
      { identifier: "ada@example.com", secret: "correct-passphrase" },
      { cookies: jar, returnTo: "/dashboard?tab=overview" },
    );

    assert.equal(outcome.status, "authenticated");
    assert.equal(outcome.redirectTo, "/dashboard?tab=overview");
    assert.equal(outcome.session.user.id, "u_1");
    assert.equal("credentials" in outcome.session, false);
    assert.equal(JSON.stringify(outcome).includes("at_live_secret"), false);
    assert.equal(JSON.stringify(outcome).includes("rt_live_secret"), false);

    // Cookie was replaced with a freshly rotated internal session ID (session fixation defense).
    const storedRaw = readSessionCookieValue(jar, service.cookieConfig);
    const stored = unsealSessionCookie(storedRaw, TEST_SECRET, "__Host-nf_session");
    assert.ok(stored);
    assert.notEqual(stored.id, "prior_guest_session_0001");
    assert.equal(stored.credentials.sessionId, "backend_session_handle_001");
  });

  test("invalid login credentials normalize 400, 401, 403, 404, and 422 into identical anti-enumeration responses", async () => {
    for (const status of [400, 401, 403, 404, 422]) {
      const http = createMockBackendFetch(
        async () =>
          new Response(JSON.stringify({ detail: `Account lookup detail for status ${status}` }), {
            status,
            headers: { "content-type": "application/json" },
          }),
      );
      const adapter = createRestAuthAdapter({ client: http });
      const service = createAuthService({
        adapter,
        strategy: "token",
        secret: TEST_SECRET,
        isProduction: true,
      });
      const jar = createCookieJar();

      const outcome = await service.login(
        { identifier: "unknown@example.com", secret: "wrong" },
        { cookies: jar },
      );

      assert.equal(outcome.status, "failed");
      assert.equal(outcome.error.kind, "invalid-credentials");
      assert.equal(outcome.error.message, "Invalid credentials.");
      assert.equal(outcome.error.message.includes("Account lookup"), false);
      assert.equal(jar.entries.size, 0);
    }
  });

  test("malformed backend responses are rejected by Zod runtime validation without leaking payload contents", async () => {
    const http = createMockBackendFetch(
      async () =>
        new Response(
          JSON.stringify({ unexpectedField: "sensitive-raw-backend-dump", user: null }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    const adapter = createRestAuthAdapter({ client: http });

    await assert.rejects(
      () => adapter.login({ identifier: "ada@example.com", secret: "passphrase" }),
      (error) => {
        assert.ok(isAuthenticationError(error));
        assert.equal(error.kind, "unexpected");
        assert.equal(error.message.includes("sensitive-raw-backend-dump"), false);
        assert.equal(JSON.stringify(error.toJSON()).includes("sensitive-raw-backend-dump"), false);
        return true;
      },
    );
  });

  test("session retrieval distinguishes authenticated, expired, malformed, unauthenticated, and temporary backend failures", async () => {
    let backendMode = "ok";
    const http = createMockBackendFetch(async (_input, init) => {
      if (backendMode === "outage") {
        return new Response("upstream unavailable", { status: 503 });
      }
      if (backendMode === "rejected") {
        return new Response(JSON.stringify({ code: "session_revoked" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      const headers = new Headers(init.headers);
      assert.equal(headers.get("authorization"), "Bearer opaque_sess_token_12345");
      return new Response(
        JSON.stringify({
          sessionId: "opaque_sess_token_12345",
          user: {
            id: "u_ada",
            email: "ada@example.com",
            roles: ["admin"],
            permissions: ["projects:read"],
          },
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const adapter = createRestAuthAdapter({ client: http });
    // Pure opaque cookie strategy (no local secret -> verified against backend `/auth/session`)
    const service = createAuthService({
      adapter,
      strategy: "opaque",
      isProduction: true,
    });

    // 1. Unauthenticated (missing cookie)
    const emptyJar = createCookieJar({ readOnly: true });
    const unauth = await service.resolveSessionFromCookies(emptyJar);
    assert.equal(unauth.status, "unauthenticated");
    assert.equal(unauth.reason, "missing");

    // 2. Authenticated (verified with backend)
    const validCookie = encodeOpaqueCookieValue("opaque_sess_token_12345", {
      cookieName: "__Host-nf_session",
    });
    const authJar = createCookieJar({
      readOnly: true,
      initial: { "__Host-nf_session": validCookie },
    });
    const verified = await service.resolveSessionFromCookies(authJar);
    assert.equal(verified.status, "authenticated");
    assert.equal(verified.session.user.id, "u_ada");

    // 3. Malformed cookie -> status: "unauthenticated", reason: "malformed"
    const malformedJar = createCookieJar({
      readOnly: true,
      initial: { "__Host-nf_session": "short!invalid" },
    });
    const malformed = await service.resolveSessionFromCookies(malformedJar);
    assert.equal(malformed.status, "unauthenticated");
    assert.equal(malformed.reason, "malformed");

    // 4. Temporary backend 503 -> status: "unavailable" (NOT treated as unauthenticated!)
    backendMode = "outage";
    const outage = await service.resolveSessionFromCookies(authJar);
    assert.equal(outage.status, "unavailable");
    assert.ok(isTemporaryAuthError(outage.error));
    assert.equal(isUnauthenticatedError(outage.error), false);

    // 5. Backend reports 401 -> status: "unauthenticated", reason: "rejected"
    backendMode = "rejected";
    const rejected = await service.resolveSessionFromCookies(authJar);
    assert.equal(rejected.status, "unauthenticated");
    assert.equal(rejected.reason, "rejected");
  });

  test("expired encrypted session is detected without trusting stale claims, and flags refreshable when refresh token remains valid", async () => {
    const adapter = createRestAuthAdapter({
      client: createMockBackendFetch(async () => new Response(null, { status: 204 })),
      endpoints: { refresh: "/auth/refresh" },
    });
    const service = createAuthService({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
    });

    const accessExpiredButRefreshable = sampleSession({
      credentials: {
        accessToken: "expired_at",
        refreshToken: "valid_rt",
        accessTokenExpiresAt: new Date(Date.now() - 10_000).toISOString(),
        refreshTokenExpiresAt: new Date(Date.now() + 600_000).toISOString(),
      },
    });
    const jar = createCookieJar({
      readOnly: true,
      initial: {
        "__Host-nf_session": sealSessionCookie(
          accessExpiredButRefreshable,
          TEST_SECRET,
          "__Host-nf_session",
        ),
      },
    });

    const result = await service.resolveSessionFromCookies(jar);
    assert.equal(result.status, "expired");
    assert.equal(result.refreshable, true);
  });

  test("logout revokes remote session when reachable and still clears local cookies safely when backend revocation fails", async () => {
    let shouldFailLogout = false;
    const http = createMockBackendFetch(async () => {
      if (shouldFailLogout) {
        return new Response("gateway timeout", { status: 502 });
      }
      return new Response(null, { status: 204 });
    });

    const adapter = createRestAuthAdapter({ client: http });
    const service = createAuthService({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
    });

    const session = sampleSession();
    const sealed = sealSessionCookie(session, TEST_SECRET, "__Host-nf_session");

    // Case 1: Successful remote revocation
    const jar1 = createCookieJar({
      initial: { "__Host-nf_session": sealed, "__Host-nf_csrf": "csrf_tok" },
    });
    const okLogout = await service.logout({ cookies: jar1, redirectTo: "/login" });
    assert.equal(okLogout.localCleared, true);
    assert.equal(okLogout.remoteRevoked, true);
    assert.equal(okLogout.revocationStatus, "revoked");
    assert.equal(okLogout.redirectTo, "/login");
    assert.equal(readSessionCookieValue(jar1, service.cookieConfig), undefined);

    // Case 2: Backend unreachable during logout -> local cookies cleared, remoteRevoked=false!
    shouldFailLogout = true;
    const jar2 = createCookieJar({
      initial: { "__Host-nf_session": sealed, "__Host-nf_csrf": "csrf_tok" },
    });
    const degradedLogout = await service.logout({
      cookies: jar2,
      redirectTo: "https://evil.example/phish",
    });
    assert.equal(degradedLogout.localCleared, true);
    assert.equal(degradedLogout.remoteRevoked, false);
    assert.equal(degradedLogout.revocationStatus, "backend-failed");
    // Open redirect on logout is sanitized to "/"
    assert.equal(degradedLogout.redirectTo, "/");
    assert.equal(readSessionCookieValue(jar2, service.cookieConfig), undefined);
  });

  test("pluggable server-side SessionStore keeps large session payloads out of browser cookies", async () => {
    const backingMap = new Map();
    const store = {
      async get(id) {
        return backingMap.get(id) ?? null;
      },
      async set(session) {
        backingMap.set(session.id, session);
      },
      async delete(id) {
        backingMap.delete(id);
      },
    };

    const largePermissions = Array.from({ length: 100 }, (_, idx) => `domain_${idx}:manage`);
    const http = createMockBackendFetch(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/v1/auth/login") {
        return new Response(
          JSON.stringify({
            sessionId: "server_store_sess_0001",
            user: {
              id: "u_enterprise",
              email: "enterprise@example.com",
              roles: ["admin"],
              permissions: largePermissions,
            },
            accessToken: "x".repeat(4_000),
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          user: {
            id: "u_enterprise",
            email: "enterprise@example.com",
            roles: ["admin"],
            permissions: largePermissions,
          },
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const adapter = createRestAuthAdapter({ client: http });
    const service = createAuthService({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      sessionStore: store,
      isProduction: true,
    });

    const jar = createCookieJar();
    const loginRes = await service.login(
      { identifier: "enterprise@example.com", secret: "passphrase" },
      { cookies: jar },
    );
    assert.equal(loginRes.status, "authenticated");
    assert.equal(loginRes.session.user.permissions.length, 100);

    const rawCookie = readSessionCookieValue(jar, service.cookieConfig);
    assert.ok(rawCookie.length < 200, "Cookie holds only signed opaque handle, not 4 KB token");

    const verified = await service.resolveSessionFromCookies(jar);
    assert.equal(verified.status, "authenticated");
    assert.equal(verified.session.user.id, "u_enterprise");

    await service.logout({ cookies: jar });
    assert.equal(backingMap.size, 0);
  });

  test("Next runtime helpers (getSession, getCurrentUser, requireSession) isolate per-request cookie contexts", async () => {
    const adaSession = sampleSession();
    const adapter = createRestAuthAdapter({
      client: createMockBackendFetch(
        async () =>
          new Response(
            JSON.stringify({
              user: adaSession.user,
              expiresAt: adaSession.expiresAt,
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
      ),
    });
    const runtime = createNextAuthRuntime({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
    });

    // Request 1: Authenticated Ada
    nextHeaders.__setNextRequestContext({
      cookieJar: createCookieJar({
        readOnly: true,
        initial: {
          "__Host-nf_session": sealSessionCookie(adaSession, TEST_SECRET, "__Host-nf_session"),
        },
      }),
    });
    const req1User = await runtime.getCurrentUser();
    assert.equal(req1User?.id, "user_ada");

    // Request 2: Unauthenticated visitor — zero cross-request leakage from Request 1!
    // Note: in plain Node outside Next's AsyncLocalStorage request scope, a fresh runtime instance
    // represents a separate request render tree.
    const runtimeReq2 = createNextAuthRuntime({
      adapter,
      strategy: "token",
      secret: TEST_SECRET,
      isProduction: true,
    });
    nextHeaders.__setNextRequestContext({
      cookieJar: createCookieJar({ readOnly: true }),
    });
    const req2Session = await runtimeReq2.getSession();
    assert.equal(req2Session, null);

    await assert.rejects(
      () => runtimeReq2.requireSession({ onUnauthenticated: "throw" }),
      (error) => isAuthenticationError(error) && error.kind === "unauthenticated",
    );
    await assert.rejects(
      () => runtimeReq2.requireSession({ loginPath: "/login", returnTo: "/projects" }),
      (error) =>
        error.name === "NextRedirectSignal" && error.destination === "/login?returnTo=%2Fprojects",
    );
  });

  test("toPublicSession strictly strips credentials and internal session handles", () => {
    const raw = sampleSession();
    const pub = toPublicSession(raw);
    assert.deepEqual(Object.keys(pub).sort(), ["expiresAt", "user"]);
    assert.equal("credentials" in pub, false);
    assert.equal("id" in pub, false);
    assert.equal(AuthenticationError !== undefined, true);
  });
});
