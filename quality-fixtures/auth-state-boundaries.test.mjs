// Validation of P7 TanStack Query cache integration (logout cleanup, identity/tenant switch
// isolation, in-flight query cancellation, stale response eviction, public cache preservation,
// single retry ownership) and structural/playground fixture verification.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, importSource, loadPackages, templateRoot } from "./auth-harness.mjs";

const [
  queryClientMod,
  retryMod,
  queryIsolationMod,
  errorsMod,
  apiErrorsMod,
  httpClientMod,
  restAdapterMod,
  packages,
] = await Promise.all([
  importSource("lib/query/query-client.ts"),
  importSource("lib/query/retry.ts"),
  importSource("lib/auth/client/query-isolation.ts"),
  importSource("lib/auth/errors.ts"),
  importSource("lib/api/errors.ts"),
  importSource("lib/api/http-client.ts"),
  importSource("lib/auth/adapters/rest-adapter.ts"),
  loadPackages(),
]);

const { createQueryClient } = queryClientMod;
const { shouldRetryQuery } = retryMod;
const { clearPrivateQueryCache, createAuthCacheGuard, getAuthIdentityKey, scopedQueryKey } =
  queryIsolationMod;
const { AuthenticationError } = errorsMod;
const { ApiError } = apiErrorsMod;
const { createHttpClient } = httpClientMod;
const { createRestAuthAdapter } = restAdapterMod;
const { reactQuery } = packages;

describe("TanStack Query authentication cache isolation", () => {
  test("logout cancels in-flight private queries, removes private cache data, resets registered stores, and preserves explicit public queries", async () => {
    const queryClient = createQueryClient();

    // Fetch public query (explicitly marked `meta: { authScope: "public" }`) and private query
    await queryClient.fetchQuery({
      queryKey: ["announcements", "list"],
      queryFn: async () => [{ id: "pub_1" }],
      meta: { authScope: "public" },
    });
    await queryClient.fetchQuery({
      queryKey: ["notes", "private"],
      queryFn: async () => [{ id: "ada_secret_note" }],
    });

    // Start an in-flight private query and verify its AbortSignal cancels on logout cleanup
    let inFlightSignalAborted = false;
    const slowPrivateFetch = queryClient.fetchQuery({
      queryKey: ["projects", "in-flight"],
      queryFn: ({ signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => {
              inFlightSignalAborted = true;
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        }),
    });

    await new Promise((resolve) => setTimeout(resolve, 5));

    let storeResetCount = 0;
    await clearPrivateQueryCache(queryClient, [
      () => {
        storeResetCount += 1;
      },
    ]);
    await assert.rejects(slowPrivateFetch);

    assert.equal(inFlightSignalAborted, true);
    assert.equal(storeResetCount, 1);
    assert.equal(queryClient.getQueryData(["notes", "private"]), undefined);
    assert.deepEqual(queryClient.getQueryData(["announcements", "list"]), [{ id: "pub_1" }]);
  });

  test("identity and tenant transitions isolate private caches and evict late responses from a previous user", async () => {
    const queryClient = createQueryClient();
    const ada = { id: "user_ada", tenantId: "acme-corp", roles: [], permissions: [] };
    const grace = { id: "user_grace", tenantId: "acme-corp", roles: [], permissions: [] };
    const graceTenantB = { id: "user_grace", tenantId: "globex-inc", roles: [], permissions: [] };

    const guard = createAuthCacheGuard(queryClient, { initialIdentity: ada });

    try {
      assert.equal(guard.activeIdentityKey, "user_ada::acme-corp");
      assert.deepEqual(scopedQueryKey(ada, "notes"), [
        { scope: "auth-scope", userId: "user_ada", tenantId: "acme-corp" },
        "notes",
      ]);

      queryClient.setQueryData(["profile"], { owner: "Ada" });

      // Simulate a slow request initiated while Ada was signed in whose network resolver ignores
      // AbortSignal and resolves AFTER Ada switches to Grace!
      let resolveLateAdaResponse;
      const latePromise = queryClient
        .fetchQuery({
          queryKey: ["ada-late-query"],
          queryFn: () =>
            new Promise((resolve) => {
              resolveLateAdaResponse = resolve;
            }),
        })
        .catch(() => undefined);

      await new Promise((resolve) => setTimeout(resolve, 5));

      // Switch identity to Grace -> clears Ada's cache & advances epoch
      const switched = await guard.transitionIdentity(grace);
      assert.equal(switched, true);
      assert.equal(guard.activeIdentityKey, "user_grace::acme-corp");
      assert.equal(queryClient.getQueryData(["profile"]), undefined);

      // Tenant change for the same user ID ALSO triggers full private cache isolation!
      queryClient.setQueryData(["tenant-secrets"], { tenant: "acme-corp" });
      const tenantSwitched = await guard.transitionIdentity(graceTenantB);
      assert.equal(tenantSwitched, true);
      assert.equal(guard.activeIdentityKey, "user_grace::globex-inc");
      assert.equal(queryClient.getQueryData(["tenant-secrets"]), undefined);

      // Now resolve Ada's stale in-flight promise after the identity transition:
      resolveLateAdaResponse({ leakedSecret: "ada-private-payload" });
      await latePromise;
      await new Promise((resolve) => setTimeout(resolve, 5));

      // The QueryCache subscription guard must have evicted the stale write immediately!
      assert.equal(queryClient.getQueryData(["ada-late-query"]), undefined);

      // Also verify `scopedQueryKey` belonging to Ada written while Grace is active is evicted
      queryClient.setQueryData(scopedQueryKey(ada, "notes"), [{ id: "stale_scoped" }]);
      assert.equal(queryClient.getQueryData(scopedQueryKey(ada, "notes")), undefined);
    } finally {
      guard.dispose();
    }

    assert.equal(getAuthIdentityKey(null), null);
    assert.ok(reactQuery.QueryClient);
  });

  test("attaching a guard keeps only the active identity's and public queries; a disposed guard stops evicting", async () => {
    const queryClient = createQueryClient();
    const ada = { id: "user_ada", tenantId: "acme-corp", roles: [], permissions: [] };
    const grace = { id: "user_grace", tenantId: "acme-corp", roles: [], permissions: [] };
    const graceTenantB = { id: "user_grace", tenantId: "globex-inc", roles: [], permissions: [] };

    queryClient.setQueryData(scopedQueryKey(ada, "projects"), ["ada"]);
    queryClient.setQueryData(scopedQueryKey(graceTenantB, "projects"), ["grace@globex"]);
    queryClient.setQueryData(scopedQueryKey(grace, "projects"), ["grace"]);
    queryClient.setQueryData(["people", "list"], ["fetched before the guard; owner unknown"]);
    await queryClient.fetchQuery({
      queryKey: ["announcements"],
      queryFn: async () => ["public"],
      meta: { authScope: "public" },
    });

    const graceGuard = createAuthCacheGuard(queryClient, { initialIdentity: grace });
    assert.equal(queryClient.getQueryData(scopedQueryKey(ada, "projects")), undefined);
    assert.equal(queryClient.getQueryData(scopedQueryKey(graceTenantB, "projects")), undefined);
    assert.equal(queryClient.getQueryData(["people", "list"]), undefined);
    assert.deepEqual(queryClient.getQueryData(scopedQueryKey(grace, "projects")), ["grace"]);
    assert.deepEqual(queryClient.getQueryData(["announcements"]), ["public"]);

    queryClient.setQueryData(scopedQueryKey(grace, "projects"), ["grace", "fresh"]);
    assert.deepEqual(queryClient.getQueryData(scopedQueryKey(grace, "projects")), [
      "grace",
      "fresh",
    ]);
    graceGuard.dispose();

    // A logged-out guard evicts every private write; once disposed it must no longer interfere,
    // so the provider's remounted guard owns the cache alone.
    const discardedGuard = createAuthCacheGuard(queryClient);
    discardedGuard.dispose();
    const remountedGuard = createAuthCacheGuard(queryClient, { initialIdentity: ada });
    try {
      queryClient.setQueryData(scopedQueryKey(ada, "projects"), ["ada", "fresh"]);
      assert.deepEqual(queryClient.getQueryData(scopedQueryKey(ada, "projects")), ["ada", "fresh"]);
    } finally {
      remountedGuard.dispose();
    }
  });

  test("the provider's effect sequence (setup, Strict Mode cleanup, setup) leaves exactly one subscriber; an abandoned guard reproduces the refetch-loop eviction", () => {
    const queryClient = createQueryClient();
    const queryCache = queryClient.getQueryCache();
    const ada = { id: "user_ada", tenantId: "acme-corp", roles: [], permissions: [] };
    const baseline = queryCache.listeners.size;

    const firstSetup = createAuthCacheGuard(queryClient, { initialIdentity: ada });
    firstSetup.dispose();
    const secondSetup = createAuthCacheGuard(queryClient, { initialIdentity: ada });
    assert.equal(queryCache.listeners.size, baseline + 1);

    queryClient.setQueryData(scopedQueryKey(ada, "projects"), ["ada"]);
    assert.deepEqual(queryClient.getQueryData(scopedQueryKey(ada, "projects")), ["ada"]);

    // The defect: a guard created during render and discarded by React is never disposed. It has no
    // identity, so it evicts every private result the active user fetches.
    const abandonedRenderGuard = createAuthCacheGuard(queryClient);
    queryClient.setQueryData(scopedQueryKey(ada, "projects"), ["ada", "refetched"]);
    assert.equal(queryClient.getQueryData(scopedQueryKey(ada, "projects")), undefined);
    abandonedRenderGuard.dispose();

    secondSetup.dispose();
    assert.equal(queryCache.listeners.size, baseline);
  });

  test("preserves P7 single retry ownership: 401 and 403 errors are never retried by TanStack Query", () => {
    assert.equal(shouldRetryQuery(0, new ApiError({ kind: "http", status: 401 })), false);
    assert.equal(shouldRetryQuery(0, new ApiError({ kind: "http", status: 403 })), false);
    assert.equal(shouldRetryQuery(0, new AuthenticationError({ kind: "unauthenticated" })), false);
    assert.equal(shouldRetryQuery(0, new AuthenticationError({ kind: "unauthorized" })), false);
    // Transient 503 ApiError still retries once at Query layer as established in P7
    assert.equal(
      shouldRetryQuery(0, new ApiError({ kind: "http", status: 503, retryable: true })),
      true,
    );
  });
});

describe("template architectural invariants for authentication", () => {
  test("root layout stays a Server Component without AuthProvider, keeping public routes static", () => {
    for (const layout of ["src/app/layout.tsx", "src/app/[locale]/layout.tsx"]) {
      const source = readFileSync(path.join(templateRoot, layout), "utf8");
      assert.doesNotMatch(source, /["']use client["']/, layout);
      assert.doesNotMatch(source, /AuthProvider|SessionProvider|cookies\(|headers\(/, layout);
    }
  });

  test("AuthProvider creates and disposes the query cache guard inside one effect, never during render", () => {
    const source = readFileSync(path.join(templateRoot, "src/providers/auth-provider.tsx"), "utf8");
    assert.doesNotMatch(source, /use(?:Memo|State)\(\s*\(\)\s*=>\s*createAuthCacheGuard/);
    assert.match(
      source,
      /useEffect\(\(\) => \{\s*const guard = createAuthCacheGuard\([\s\S]*?return \(\) => \{\s*guard\.dispose\(\);/,
    );
  });

  test("src/lib/auth has no barrel file that could pull server modules into browser bundles, and client guards never import server modules", () => {
    assert.equal(existsSync(path.join(templateRoot, "src/lib/auth/index.ts")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/lib/auth/server/index.ts")), false);

    const guardDir = path.join(templateRoot, "src/components/shared/auth");
    const guardFiles = readdirSync(guardDir).filter(
      (name) => name.endsWith(".tsx") && !/\.(test|spec)\.tsx$/.test(name),
    );
    assert.ok(guardFiles.includes("login-form.tsx"));
    assert.ok(guardFiles.includes("auth-guard.tsx"));
    assert.ok(guardFiles.includes("guest-guard.tsx"));
    for (const file of guardFiles) {
      const source = readFileSync(path.join(guardDir, file), "utf8");
      assert.doesNotMatch(source, /@\/lib\/auth\/server|next\/headers|server-only/);
    }
  });

  test("canonical template ships /login with Server Actions and no playground fixtures or demo credentials", () => {
    assert.equal(existsSync(path.join(templateRoot, "src/app/showcase")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/app/[locale]/showcase")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/app/api/playground")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/app/api/health/route.ts")), true);
    assert.equal(existsSync(path.join(templateRoot, "src/features")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/app/login/page.tsx")), false);
    assert.equal(existsSync(path.join(templateRoot, "src/app/[locale]/login/page.tsx")), true);
    assert.equal(existsSync(path.join(templateRoot, "src/lib/auth/server/actions.ts")), true);
    const actions = readFileSync(path.join(templateRoot, "src/lib/auth/server/actions.ts"), "utf8");
    assert.match(actions, /loginAction/);
    assert.match(actions, /logoutAction/);
    assert.match(actions, /refreshSessionAction/);
    assert.doesNotMatch(actions, /demo-|playground-only|hardcoded password/i);
    const loginPage = readFileSync(
      path.join(templateRoot, "src/app/[locale]/login/page.tsx"),
      "utf8",
    );
    assert.match(loginPage, /auth-provider-actions/);
    assert.match(loginPage, /LoginForm/);
    assert.doesNotMatch(loginPage, /demo-admin-pass|ada@demo/);
  });
});

describe("playground auth fixture backend (monorepo overlay only)", { skip: !hasOverlay }, () => {
  test("demonstration identities authenticate via createRestAuthAdapter, rotate refresh tokens, and isolate private notes", async () => {
    const fixture = await importSource("features/auth-showcase/api/fixture-backend.server.ts");
    const http = createHttpClient({
      baseUrl: "https://fixture.auth.internal/v1",
      fetch: fixture.fixtureBackendFetch,
    });
    const adapter = createRestAuthAdapter({ client: http });

    const adaLogin = await adapter.login({
      identifier: "ada@demo.example",
      secret: "demo-admin-pass",
    });
    const linusLogin = await adapter.login({
      identifier: "linus@demo.example",
      secret: "demo-viewer-pass",
    });

    assert.deepEqual(adaLogin.user.roles, ["admin"]);
    assert.deepEqual(linusLogin.user.roles, ["viewer"]);
    assert.notEqual(adaLogin.user.tenantId, linusLogin.user.tenantId);

    // Private notes endpoint isolates data per bearer token
    const adaNotes = await http.get("/private-notes", {
      headers: { authorization: `Bearer ${adaLogin.accessToken}` },
    });
    const linusNotes = await http.get("/private-notes", {
      headers: { authorization: `Bearer ${linusLogin.accessToken}` },
    });
    assert.notEqual(adaNotes.notes[0].title, linusNotes.notes[0].title);

    // Refresh token rotation invalidates the previous refresh token immediately
    const rotated = await adapter.refresh({
      refreshToken: adaLogin.refreshToken,
      sessionId: adaLogin.sessionId,
    });
    assert.notEqual(rotated.refreshToken, adaLogin.refreshToken);
    await assert.rejects(() =>
      adapter.refresh({
        refreshToken: adaLogin.refreshToken,
        sessionId: adaLogin.sessionId,
      }),
    );
  });
});
