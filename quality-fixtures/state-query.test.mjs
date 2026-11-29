// TanStack Query foundation: retry classification, QueryClient defaults and lifecycle, retry and
// hydration behavior against a real client, and safe error presentation.
import assert from "node:assert/strict";
import { after, afterEach, describe, test } from "node:test";

import { importSource, loadPackages, makeApiErrors } from "./state-harness.mjs";

const { reactQuery } = await loadPackages();
const { QueryObserver, MutationObserver, environmentManager, dehydrate, hydrate } = reactQuery;
const retry = await importSource("lib/query/retry.ts");
const rawQueryClientModule = await importSource("lib/query/query-client.ts");
const queryErrors = await importSource("lib/query/errors.ts");
const { http, kind } = await makeApiErrors();

// Browser-mode clients schedule garbage-collection timers that would keep the test process alive.
const created = [];
const queryClientModule = {
  createQueryClient: (config) => {
    const client = rawQueryClientModule.createQueryClient(config);
    created.push(client);
    return client;
  },
  getQueryClient: () => {
    const client = rawQueryClientModule.getQueryClient();
    created.push(client);
    return client;
  },
};
after(() => created.forEach((client) => client.clear()));

const asBrowser = () => environmentManager.setIsServer(() => false);
const asServer = () => environmentManager.setIsServer(() => true);
afterEach(() => environmentManager.setIsServer(() => typeof window === "undefined"));

/** Resolves with the first settled result of a query observed through a real client. */
function settle(client, options) {
  const observer = new QueryObserver(client, options);
  return new Promise((resolve) => {
    const unsubscribe = observer.subscribe((result) => {
      if (result.status === "pending") return;
      unsubscribe();
      resolve(result);
    });
  });
}

describe("retry classification", () => {
  test("network errors and retryable HTTP statuses are retried once", () => {
    for (const error of [kind("network"), http(408), http(429), http(502), http(503), http(504)]) {
      assert.equal(retry.shouldRetryQuery(0, error), true, `${error.kind} ${error.status}`);
      assert.equal(retry.shouldRetryQuery(1, error), false, "at most one retry by default");
    }
  });

  test("nothing else is retried", () => {
    const nonRetryable = [
      kind("cancelled"),
      kind("timeout"),
      kind("parse"),
      kind("response-validation"),
      kind("invalid-request"),
      http(400),
      http(401),
      http(403),
      http(404),
      http(409),
      http(422),
      http(500),
      new Error("boom"),
      "boom",
      undefined,
    ];
    for (const error of nonRetryable) {
      assert.equal(retry.shouldRetryQuery(0, error), false, String(error?.kind ?? error));
    }
  });

  test("401 and 403 are never retried even if an error claims to be retryable", () => {
    assert.equal(retry.shouldRetryQuery(0, http(401, { retryable: true })), false);
    assert.equal(retry.shouldRetryQuery(0, http(403, { retryable: true })), false);
  });

  test("a Retry-After longer than the maximum delay disables the retry", () => {
    assert.equal(retry.shouldRetryQuery(0, http(429, { retryAfterMs: 5000 })), true);
    assert.equal(retry.shouldRetryQuery(0, http(429, { retryAfterMs: 5001 })), false);
    const policy = retry.resolveQueryRetryPolicy({ maxDelayMs: 100 });
    assert.equal(retry.shouldRetryQuery(0, http(503, { retryAfterMs: 101 }), policy), false);
  });

  test("delays double, honor Retry-After, and never exceed the maximum", () => {
    const error = http(503);
    assert.equal(retry.getQueryRetryDelayMs(0, error), 1000);
    assert.equal(retry.getQueryRetryDelayMs(1, error), 2000);
    assert.equal(retry.getQueryRetryDelayMs(10, error), 5000);
    assert.equal(retry.getQueryRetryDelayMs(0, http(429, { retryAfterMs: 3000 })), 3000);
    assert.equal(retry.getQueryRetryDelayMs(0, http(429, { retryAfterMs: 0 })), 0);
  });

  test("the policy is configurable and validated", () => {
    const policy = retry.resolveQueryRetryPolicy({ maxRetries: 3, baseDelayMs: 10 });
    assert.deepEqual({ ...policy }, { maxRetries: 3, baseDelayMs: 10, maxDelayMs: 5000 });
    assert.equal(retry.shouldRetryQuery(2, kind("network"), policy), true);
    assert.equal(retry.shouldRetryQuery(3, kind("network"), policy), false);
    assert.equal(
      retry.shouldRetryQuery(0, kind("network"), retry.resolveQueryRetryPolicy({ maxRetries: 0 })),
      false,
    );
    for (const invalid of [{ maxRetries: -1 }, { maxRetries: 1.5 }, { baseDelayMs: Number.NaN }]) {
      assert.throws(() => retry.resolveQueryRetryPolicy(invalid), RangeError);
    }
    assert.ok(Object.isFrozen(policy));
  });
});

describe("QueryClient defaults", () => {
  test("browser defaults", () => {
    asBrowser();
    const options = queryClientModule.createQueryClient().getDefaultOptions();
    assert.equal(options.queries.staleTime, 60_000);
    assert.equal(options.queries.gcTime, 300_000);
    assert.equal(options.queries.refetchOnWindowFocus, false);
    assert.equal(options.queries.refetchOnReconnect, true);
    assert.equal(options.queries.refetchOnMount, true);
    assert.equal(typeof options.queries.retry, "function");
    assert.equal(options.mutations.retry, false);
  });

  test("server defaults: no retries and no timer that would keep the client alive", () => {
    asServer();
    const options = queryClientModule.createQueryClient().getDefaultOptions();
    assert.equal(options.queries.retry, false);
    assert.equal(options.queries.gcTime, Infinity);
    assert.equal(options.queries.staleTime, 60_000);
    assert.equal(options.mutations.retry, false);
  });

  test("defaults are overridable per section without losing the others", () => {
    asBrowser();
    const client = queryClientModule.createQueryClient({
      defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: true } },
    });
    const options = client.getDefaultOptions();
    assert.equal(options.queries.staleTime, 5_000);
    assert.equal(options.queries.refetchOnWindowFocus, true);
    assert.equal(options.queries.gcTime, 300_000);
    assert.equal(options.mutations.retry, false);
    assert.equal(typeof options.dehydrate.shouldDehydrateQuery, "function");
  });

  test("the retry policy is configurable", async () => {
    asBrowser();
    let calls = 0;
    const client = queryClientModule.createQueryClient({
      retry: { maxRetries: 2, baseDelayMs: 1, maxDelayMs: 2 },
    });
    const result = await settle(client, {
      queryKey: ["configurable"],
      queryFn: () => {
        calls += 1;
        throw http(503);
      },
    });
    assert.equal(result.status, "error");
    assert.equal(calls, 3);
  });
});

describe("QueryClient lifecycle", () => {
  test("createQueryClient returns independent clients with independent caches", () => {
    const a = queryClientModule.createQueryClient();
    const b = queryClientModule.createQueryClient();
    assert.notEqual(a, b);
    a.setQueryData(["user", 1], { name: "private to a" });
    assert.equal(b.getQueryData(["user", 1]), undefined);
  });

  test("on the server getQueryClient never returns a shared client", () => {
    asServer();
    const first = queryClientModule.getQueryClient();
    const second = queryClientModule.getQueryClient();
    assert.notEqual(first, second);
    first.setQueryData(["user", 1], { name: "request one" });
    assert.equal(second.getQueryData(["user", 1]), undefined);
  });

  test("in the browser getQueryClient returns one stable client", () => {
    asBrowser();
    const first = queryClientModule.getQueryClient();
    assert.equal(queryClientModule.getQueryClient(), first);
    assert.equal(first.getDefaultOptions().queries.gcTime, 300_000);
  });
});

describe("retry behavior with a real client", () => {
  const fast = { retry: { baseDelayMs: 1, maxDelayMs: 2 } };

  test("a transient failure is retried once and can recover", async () => {
    asBrowser();
    let calls = 0;
    const result = await settle(queryClientModule.createQueryClient(fast), {
      queryKey: ["transient"],
      queryFn: () => {
        calls += 1;
        if (calls === 1) throw http(503);
        return "ok";
      },
    });
    assert.equal(result.status, "success");
    assert.equal(calls, 2);
  });

  test("a persistent transient failure stops after one retry", async () => {
    asBrowser();
    let calls = 0;
    const result = await settle(queryClientModule.createQueryClient(fast), {
      queryKey: ["persistent"],
      queryFn: () => {
        calls += 1;
        throw kind("network");
      },
    });
    assert.equal(result.status, "error");
    assert.equal(calls, 2);
  });

  for (const [label, error] of [
    ["401", http(401)],
    ["403", http(403)],
    ["404", http(404)],
    ["cancelled", kind("cancelled")],
    ["response-validation", kind("response-validation")],
    ["parse", kind("parse")],
    ["invalid-request", kind("invalid-request")],
  ]) {
    test(`${label} fails immediately without a retry`, async () => {
      asBrowser();
      let calls = 0;
      const result = await settle(queryClientModule.createQueryClient(fast), {
        queryKey: ["no-retry", label],
        queryFn: () => {
          calls += 1;
          throw error;
        },
      });
      assert.equal(result.status, "error");
      assert.equal(result.error, error, "the normalized error is preserved");
      assert.equal(calls, 1);
    });
  }

  test("queries on the server are never retried", async () => {
    asServer();
    let calls = 0;
    const result = await settle(queryClientModule.createQueryClient(fast), {
      queryKey: ["server-no-retry"],
      queryFn: () => {
        calls += 1;
        throw http(503);
      },
    });
    assert.equal(result.status, "error");
    assert.equal(calls, 1);
  });

  test("mutations are never retried automatically", async () => {
    asBrowser();
    let calls = 0;
    const client = queryClientModule.createQueryClient(fast);
    const observer = new MutationObserver(client, {
      mutationFn: () => {
        calls += 1;
        throw http(503);
      },
    });
    await assert.rejects(observer.mutate());
    assert.equal(calls, 1);
  });
});

describe("hydration and dehydration", () => {
  test("data prefetched on a server client is usable in the browser without a refetch", async () => {
    asServer();
    const serverClient = queryClientModule.createQueryClient();
    await serverClient.prefetchQuery({ queryKey: ["people", "list"], queryFn: () => ["ada"] });

    asBrowser();
    const browserClient = queryClientModule.createQueryClient();
    hydrate(browserClient, dehydrate(serverClient));
    let calls = 0;
    const observer = new QueryObserver(browserClient, {
      queryKey: ["people", "list"],
      queryFn: () => {
        calls += 1;
        return ["fresh"];
      },
    });
    const unsubscribe = observer.subscribe(() => {});
    assert.deepEqual(observer.getCurrentResult().data, ["ada"]);
    assert.equal(observer.getCurrentResult().fetchStatus, "idle", "fresh data is not refetched");
    unsubscribe();
    assert.equal(calls, 0);
  });

  test("only successful queries are dehydrated; failed prefetches are left to the browser", async () => {
    asServer();
    const client = queryClientModule.createQueryClient();
    await client.prefetchQuery({ queryKey: ["ok"], queryFn: () => 1 });
    await client.prefetchQuery({
      queryKey: ["failed"],
      queryFn: () => {
        throw http(500);
      },
    });
    const keys = dehydrate(client).queries.map((query) => query.queryKey[0]);
    assert.deepEqual(keys, ["ok"]);
  });

  test("a query still in flight is not dehydrated (nothing is streamed to the browser)", async () => {
    asServer();
    const client = queryClientModule.createQueryClient();
    let release;
    const pending = client.prefetchQuery({
      queryKey: ["slow"],
      queryFn: () => new Promise((resolve) => (release = () => resolve("late"))),
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(dehydrate(client).queries, []);
    release();
    await pending;
    assert.deepEqual(
      dehydrate(client).queries.map((query) => query.queryKey[0]),
      ["slow"],
    );
  });

  test("a query marked meta.dehydrate=false never leaves the server", async () => {
    asServer();
    const client = queryClientModule.createQueryClient();
    await client.prefetchQuery({ queryKey: ["public"], queryFn: () => "shown" });
    await client.prefetchQuery({
      queryKey: ["private"],
      queryFn: () => "secret",
      meta: { dehydrate: false },
    });
    const state = dehydrate(client);
    assert.deepEqual(
      state.queries.map((query) => query.queryKey[0]),
      ["public"],
    );
    assert.ok(!JSON.stringify(state).includes("secret"));
  });

  test("two server clients do not share cached data", async () => {
    asServer();
    const requestA = queryClientModule.createQueryClient();
    const requestB = queryClientModule.createQueryClient();
    await requestA.prefetchQuery({ queryKey: ["me"], queryFn: () => "user a" });
    assert.deepEqual(dehydrate(requestB).queries, []);
  });
});

describe("error presentation", () => {
  test("an ApiError exposes its safe message and request id", () => {
    const description = queryErrors.describeQueryError(http(404, { requestId: "req-1" }));
    assert.equal(description.message, "The requested resource was not found.");
    assert.equal(description.reference, "req-1");
  });

  test("anything else is replaced by a generic sentence", () => {
    for (const error of [
      new Error("password=hunter2 at /srv/app.js:42"),
      "raw string",
      { message: "object" },
      undefined,
    ]) {
      const description = queryErrors.describeQueryError(error);
      assert.equal(description.message, "Something went wrong. Please try again.");
      assert.equal(description.reference, undefined);
    }
  });
});
