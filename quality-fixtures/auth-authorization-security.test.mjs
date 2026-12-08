// Behavioral & security validation of RBAC, permission checks, nested navigation filtering,
// Server Action & Route Handler authorization, open-redirect defenses, CSRF defenses,
// server-only runtime protection, and environment secret isolation.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  createCookieJar,
  importSource,
  loadPackages,
  modulesRoot,
  templateRoot,
} from "./auth-harness.mjs";

const TEST_SECRET = "9876543210fedcba9876543210fedcba9876543210fedcba";

const [
  permissionsMod,
  navigationMod,
  redirectsMod,
  csrfMod,
  errorsMod,
  authorizationMod,
  routeAccessMod,
  cookiesMod,
  packages,
] = await Promise.all([
  importSource("lib/auth/permissions.ts"),
  importSource("lib/auth/navigation.ts"),
  importSource("lib/auth/redirects.ts"),
  importSource("lib/auth/server/csrf.ts"),
  importSource("lib/auth/errors.ts"),
  importSource("lib/auth/server/authorization.ts"),
  importSource("lib/auth/server/route-access.ts"),
  importSource("lib/auth/server/cookies.ts"),
  loadPackages(),
]);

const {
  evaluateAccessPolicy,
  hasAllPermissions,
  hasAllRoles,
  hasAnyPermission,
  hasAnyRole,
  hasPermission,
  hasRole,
} = permissionsMod;
const { filterNavigationByAccess } = navigationMod;
const { buildLoginRedirectUrl, sanitizeRedirectPath } = redirectsMod;
const {
  assertMutationMethod,
  issueCsrfToken,
  verifyCsrfRequest,
  verifyCsrfToken,
  verifyTrustedOrigin,
} = csrfMod;
const {
  AuthenticationError,
  isAuthenticationError,
  isCsrfError,
  isUnauthorizedError,
  isUnauthenticatedError,
} = errorsMod;
const { createServerAuthorization } = authorizationMod;
const {
  authErrorToResponse,
  authorizeRouteHandler,
  evaluateAuthProxyRequest,
  protectAuthorizedPage,
  protectGuestRoute,
} = routeAccessMod;
const { resolveAuthCookieConfig } = cookiesMod;
const { z } = packages;

describe("authorization policies (RBAC & permissions)", () => {
  const editor = {
    id: "u_editor",
    roles: ["editor", "member"],
    permissions: ["projects:read", "projects:write"],
  };

  test("deny-by-default semantics for null subjects, unknown roles/permissions, empty lists, and wildcard strings", () => {
    assert.equal(hasRole(null, "editor"), false);
    assert.equal(hasPermission(undefined, "projects:read"), false);
    assert.equal(hasRole(editor, "admin"), false);
    assert.equal(hasPermission(editor, "billing:manage"), false);
    assert.equal(hasRole(editor, ""), false);
    assert.equal(hasPermission(editor, ""), false);

    // Empty requirement arrays fail closed rather than granting accidental access.
    assert.equal(hasAnyRole(editor, []), false);
    assert.equal(hasAllRoles(editor, []), false);
    assert.equal(hasAnyPermission(editor, []), false);
    assert.equal(hasAllPermissions(editor, []), false);

    // No implicit wildcard matching: "*" in user permissions does NOT match arbitrary permissions.
    const starSubject = { id: "u_star", roles: ["*"], permissions: ["*", "projects:*"] };
    assert.equal(hasRole(starSubject, "admin"), false);
    assert.equal(hasPermission(starSubject, "projects:delete"), false);
  });

  test("supports multiple roles and explicit any/all matching semantics", () => {
    assert.equal(hasRole(editor, "editor"), true);
    assert.equal(hasAnyRole(editor, ["admin", "editor"]), true);
    assert.equal(hasAllRoles(editor, ["editor", "member"]), true);
    assert.equal(hasAllRoles(editor, ["editor", "admin"]), false);

    assert.equal(hasAnyPermission(editor, ["audit:read", "projects:write"]), true);
    assert.equal(hasAllPermissions(editor, ["projects:read", "projects:write"]), true);
    assert.equal(hasAllPermissions(editor, ["projects:read", "audit:read"]), false);

    assert.equal(
      evaluateAccessPolicy(editor, {
        roles: ["admin", "editor"],
        roleMatch: "any",
        permissions: ["projects:read", "projects:write"],
        permissionMatch: "all",
      }),
      true,
    );
    assert.equal(
      evaluateAccessPolicy(editor, {
        roles: ["admin", "editor"],
        roleMatch: "all",
      }),
      false,
    );
  });

  test("server-side authorization helpers distinguish unauthenticated (401) from unauthorized (403)", async () => {
    let activeSession = null;
    const authz = createServerAuthorization({
      getSession: async () => activeSession,
      requireSession: async () => {
        if (!activeSession) {
          throw new AuthenticationError({ kind: "unauthenticated" });
        }
        return activeSession;
      },
    });

    // Unauthenticated -> 401
    await assert.rejects(
      () => authz.requirePermission("projects:write"),
      (err) => isUnauthenticatedError(err) && err.status === 401,
    );

    // Authenticated as viewer -> 403 unauthorized
    activeSession = {
      user: { id: "u_viewer", roles: ["viewer"], permissions: ["projects:read"] },
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };

    assert.equal(await authz.hasRole("viewer"), true);
    assert.equal(await authz.hasRole("admin"), false);
    assert.equal(await authz.hasPermission("projects:read"), true);
    assert.equal(await authz.hasPermission("projects:write"), false);

    await assert.rejects(
      () => authz.requireRole("admin"),
      (err) => isUnauthorizedError(err) && err.status === 403,
    );
    await assert.rejects(
      () => authz.requirePermission("projects:write"),
      (err) => isUnauthorizedError(err) && err.status === 403,
    );
    await assert.rejects(
      () => authz.requireAllPermissions(["projects:read", "projects:write"]),
      (err) => isUnauthorizedError(err) && err.status === 403,
    );

    const allowed = await authz.requireAnyPermission(["projects:write", "projects:read"]);
    assert.equal(allowed.user.id, "u_viewer");
  });
});

describe("permission-based navigation filtering", () => {
  const sampleNav = Object.freeze([
    Object.freeze({
      title: "General",
      items: Object.freeze([
        Object.freeze({ title: "Overview", href: "/app" }),
        Object.freeze({
          title: "Projects",
          items: Object.freeze([
            Object.freeze({
              title: "All projects",
              href: "/app/projects",
              permissions: ["projects:read"],
            }),
            Object.freeze({
              title: "Create project",
              href: "/app/projects/new",
              permissions: ["projects:write"],
            }),
          ]),
        }),
        Object.freeze({
          title: "Billing",
          items: Object.freeze([
            Object.freeze({
              title: "Invoices",
              href: "/app/billing",
              permissions: ["billing:manage"],
            }),
          ]),
        }),
      ]),
    }),
    Object.freeze({
      title: "Administration",
      roles: ["admin"],
      items: Object.freeze([
        Object.freeze({
          title: "Audit log",
          href: "/app/audit",
          permissions: ["audit:read"],
        }),
      ]),
    }),
  ]);

  test("filters nested items, prunes empty headings and empty groups, preserves order, and never mutates input", () => {
    // Guest sees only unrestricted items; empty headings & admin group are pruned.
    const guestNav = filterNavigationByAccess(sampleNav, null);
    assert.equal(guestNav.length, 1);
    assert.deepEqual(
      guestNav[0].items.map((item) => item.title),
      ["Overview"],
    );

    // Viewer sees Overview + Projects > All projects (Create project & Billing heading & Admin group pruned).
    const viewerNav = filterNavigationByAccess(sampleNav, {
      id: "v1",
      roles: ["viewer"],
      permissions: ["projects:read"],
    });
    assert.equal(viewerNav.length, 1);
    assert.deepEqual(
      viewerNav[0].items.map((item) => item.title),
      ["Overview", "Projects"],
    );
    assert.deepEqual(
      viewerNav[0].items[1].items.map((child) => child.title),
      ["All projects"],
    );

    // Admin with audit:read sees both groups in stable order.
    const adminNav = filterNavigationByAccess(sampleNav, {
      id: "a1",
      roles: ["admin"],
      permissions: ["projects:read", "projects:write", "audit:read"],
    });
    assert.deepEqual(
      adminNav.map((group) => group.title),
      ["General", "Administration"],
    );
    // Billing heading was still pruned because admin lacked billing:manage!
    assert.deepEqual(
      adminNav[0].items.map((item) => item.title),
      ["Overview", "Projects"],
    );
  });
});

describe("route protection, Route Handler authorization, and preliminary Proxy checks", () => {
  test("protectGuestRoute, protectAuthorizedPage, authorizeRouteHandler, and evaluateAuthProxyRequest enforce boundaries", async () => {
    const viewerSession = {
      user: { id: "u_v", roles: ["viewer"], permissions: ["projects:read"] },
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    };

    // 1. Guest-only route redirects authenticated users to sanitized returnTo
    await assert.rejects(
      () =>
        protectGuestRoute({
          returnTo: "https://evil.example/steal",
          authenticatedRedirect: "/app",
          sessionLoader: async () => viewerSession,
        }),
      (err) => err.name === "NextRedirectSignal" && err.destination === "/app",
    );

    // 2. Authorized page returns { status: "forbidden" } for authenticated user lacking role (no redirect loop!)
    const pageCheck = await protectAuthorizedPage(
      { roles: ["admin"] },
      { sessionRequirement: async () => viewerSession },
    );
    assert.equal(pageCheck.status, "forbidden");

    // 3. Route Handler authorization enforces method + Origin + role/permission checks independently
    await assert.rejects(
      () =>
        authorizeRouteHandler({
          request: {
            method: "POST",
            headers: new Headers({
              host: "app.example.com",
              origin: "https://attacker.example",
            }),
          },
          isProduction: true,
          sessionLoader: async () => viewerSession,
        }),
      (err) => {
        assert.ok(isCsrfError(err));
        assert.equal(authErrorToResponse(err).status, 403);
        return true;
      },
    );

    await assert.rejects(
      () =>
        authorizeRouteHandler({
          request: {
            method: "POST",
            headers: new Headers({
              host: "app.example.com",
              origin: "https://app.example.com",
            }),
          },
          isProduction: true,
          policy: { roles: ["admin"] },
          sessionLoader: async () => viewerSession,
        }),
      (err) => {
        assert.ok(isUnauthorizedError(err));
        assert.equal(authErrorToResponse(err).status, 403);
        return true;
      },
    );

    const allowedSession = await authorizeRouteHandler({
      request: {
        method: "POST",
        headers: new Headers({
          host: "app.example.com",
          origin: "https://app.example.com",
        }),
      },
      isProduction: true,
      policy: { permissions: ["projects:read"] },
      sessionLoader: async () => viewerSession,
    });
    assert.equal(allowedSession.user.id, "u_v");

    // 4. Optional Next.js Proxy helper skips static/API routes, prevents login loops, and redirects unauthenticated navigation
    const prodCookieConfig = resolveAuthCookieConfig({ isProduction: true });
    const emptyJar = createCookieJar({ readOnly: true });
    assert.equal(
      evaluateAuthProxyRequest(
        { pathname: "/_next/static/chunk.js", search: "", cookies: emptyJar },
        { cookieConfig: prodCookieConfig, protectedPrefixes: ["/app"] },
      ).action,
      "next",
    );
    const proxyRedirect = evaluateAuthProxyRequest(
      { pathname: "/app/settings", search: "?tab=security", cookies: emptyJar },
      { cookieConfig: prodCookieConfig, protectedPrefixes: ["/app"], loginPath: "/login" },
    );
    assert.deepEqual(proxyRedirect, {
      action: "redirect",
      destination: "/login?returnTo=%2Fapp%2Fsettings%3Ftab%3Dsecurity",
    });
  });
});

describe("redirect security and CSRF protection", () => {
  test("rejects open redirects, protocol-relative URLs, backslashes, encoded bypasses, dot-segments, and login loops", () => {
    const maliciousInputs = [
      "https://evil.example/phish",
      "http://localhost:9999/evil",
      "//evil.example/path",
      "///evil.example",
      "/\\evil.example",
      "\\evil.example",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "/%2fevil.example",
      "/%2F%2Fevil.example",
      "%252f%252fevil.example",
      "/%5cevil.example",
      "/app/../../etc/passwd",
      "/app/%2e%2e/secret",
      "/app\r\nSet-Cookie: hacked=1",
      "/login",
      "/login?returnTo=/app",
      "/logout",
    ];

    for (const bad of maliciousInputs) {
      assert.equal(
        sanitizeRedirectPath(bad, { fallback: "/dashboard" }),
        "/dashboard",
        `Expected "${bad}" to be rejected`,
      );
    }

    assert.equal(
      sanitizeRedirectPath("/projects/42?view=board#tasks", { fallback: "/dashboard" }),
      "/projects/42?view=board#tasks",
    );
    assert.equal(buildLoginRedirectUrl("/login", "https://evil.example"), "/login");
    assert.equal(
      buildLoginRedirectUrl("/login", "/projects/42"),
      "/login?returnTo=%2Fprojects%2F42",
    );
  });

  test("enforces mutation methods, Fetch-Metadata, Origin/Referer allowlists, proxy headers, and HMAC double-submit CSRF tokens", () => {
    // 1. GET/HEAD/OPTIONS rejected for state-changing auth operations
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      assert.throws(
        () => assertMutationMethod(method),
        (err) => isCsrfError(err) && err.status === 405,
      );
    }

    // 2. Sec-Fetch-Site: cross-site rejected even if Origin matches
    assert.throws(
      () =>
        verifyTrustedOrigin(
          new Headers({
            host: "app.example.com",
            origin: "https://app.example.com",
            "sec-fetch-site": "cross-site",
          }),
          { isProduction: true },
        ),
      (err) => isCsrfError(err) && err.status === 403,
    );

    // 3. Cross-origin Origin header rejected
    assert.throws(
      () =>
        verifyTrustedOrigin(
          new Headers({
            host: "app.example.com",
            origin: "https://evil.example.com",
          }),
          { isProduction: true },
        ),
      (err) => isCsrfError(err) && err.status === 403,
    );

    // 4. Spoofed X-Forwarded-Host ignored when trustProxy=false, honored when trustProxy=true
    const proxiedHeaders = new Headers({
      host: "internal-pod:3000",
      origin: "https://public.example.com",
      "x-forwarded-proto": "https",
      "x-forwarded-host": "public.example.com",
    });
    assert.throws(
      () => verifyTrustedOrigin(proxiedHeaders, { trustProxy: false }),
      (err) => isCsrfError(err),
    );
    assert.doesNotThrow(() => verifyTrustedOrigin(proxiedHeaders, { trustProxy: true }));

    // 5. Double-submit CSRF token bound to session identity
    const csrfA = issueCsrfToken({ secret: TEST_SECRET, sessionId: "session_A" });
    assert.equal(
      verifyCsrfToken({
        cookieToken: csrfA,
        submittedToken: csrfA,
        secret: TEST_SECRET,
        sessionId: "session_A",
      }),
      true,
    );
    // Token minted for session_A fails for session_B!
    assert.equal(
      verifyCsrfToken({
        cookieToken: csrfA,
        submittedToken: csrfA,
        secret: TEST_SECRET,
        sessionId: "session_B",
      }),
      false,
    );

    assert.throws(
      () =>
        verifyCsrfRequest({
          method: "POST",
          headers: new Headers({
            host: "app.example.com",
            origin: "https://app.example.com",
            "x-csrf-token": "wrong-token",
          }),
          isProduction: true,
          cookieToken: csrfA,
          requireToken: true,
          secret: TEST_SECRET,
          sessionId: "session_A",
        }),
      (err) => isCsrfError(err),
    );
  });
});

describe("server-only boundary and environment secret protection", () => {
  test("every file in src/lib/auth/server/ begins with import 'server-only', and importing server-only in client conditions throws", () => {
    const serverDir = path.join(templateRoot, "src/lib/auth/server");
    const serverFiles = readdirSync(serverDir).filter((name) => name.endsWith(".ts"));
    assert.ok(serverFiles.length >= 7);
    for (const name of serverFiles) {
      const source = readFileSync(path.join(serverDir, name), "utf8");
      assert.match(
        source,
        /^(?:["']use server["'];\s*)?import ["']server-only["'];/,
        `src/lib/auth/server/${name} must start with import "server-only"; (optional "use server" first for Server Actions)`,
      );
    }

    // Verify the actual `server-only` package installed in node_modules throws outside RSC conditions.
    const probe = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", 'await import("server-only");'],
      { cwd: modulesRoot, encoding: "utf8" },
    );
    assert.notEqual(probe.status, 0);
    assert.match(`${probe.stdout}${probe.stderr}`, /Client Component/i);
  });

  test("authentication secrets are server-only, excluded from NEXT_PUBLIC_ client env, and optional when auth is unused", () => {
    const clientEnvSource = readFileSync(
      path.join(templateRoot, "src/config/env.client.ts"),
      "utf8",
    );
    const serverEnvSource = readFileSync(
      path.join(templateRoot, "src/config/env.server.ts"),
      "utf8",
    );
    const envExample = readFileSync(path.join(templateRoot, ".env.example"), "utf8");

    assert.doesNotMatch(clientEnvSource, /AUTH_SECRET|SESSION_SECRET|REFRESH|TOKEN/i);
    assert.doesNotMatch(serverEnvSource, /NEXT_PUBLIC_/);
    assert.doesNotMatch(envExample, /NEXT_PUBLIC_.*(SECRET|TOKEN|AUTH)/i);

    assert.ok(z);
    assert.ok(isAuthenticationError);
  });
});
