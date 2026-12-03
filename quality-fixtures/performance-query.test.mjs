// Client cache behavior that affects performance and isolation: duplicate requests are shared,
// server-prefetched data is not fetched again after hydration, and the browser cache is
// partitioned by locale.
import assert from "node:assert/strict";
import { after, afterEach, describe, test } from "node:test";

import { importSource, loadPackages } from "./performance-harness.mjs";

const { reactQuery } = await loadPackages();
const { QueryObserver, environmentManager, dehydrate, hydrate } = reactQuery;
const queryClientModule = await importSource("lib/query/query-client.ts");

const created = new Set();
const track = (client) => (created.add(client), client);
after(() => created.forEach((client) => client.clear()));

const asBrowser = () => environmentManager.setIsServer(() => false);
const asServer = () => environmentManager.setIsServer(() => true);
afterEach(() => environmentManager.setIsServer(() => typeof window === "undefined"));

function countingFetcher(value) {
  const fetcher = async () => {
    fetcher.calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return value;
  };
  fetcher.calls = 0;
  return fetcher;
}

describe("request deduplication", () => {
  test("concurrent reads of one key share a single request", async () => {
    asBrowser();
    const client = track(queryClientModule.createQueryClient());
    const queryFn = countingFetcher({ items: 3 });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => client.fetchQuery({ queryKey: ["catalog", "en"], queryFn })),
    );
    assert.equal(queryFn.calls, 1);
    assert.ok(results.every((result) => result === results[0]));
  });

  test("fresh data within staleTime is served from the cache", async () => {
    asBrowser();
    const client = track(queryClientModule.createQueryClient());
    const queryFn = countingFetcher("v1");
    await client.fetchQuery({ queryKey: ["k"], queryFn });
    await client.fetchQuery({ queryKey: ["k"], queryFn });
    assert.equal(queryFn.calls, 1);
  });
});

describe("server prefetch and hydration", () => {
  test("hydrated data is not fetched again on mount while it is fresh", async () => {
    asServer();
    const server = track(queryClientModule.createQueryClient());
    await server.prefetchQuery({ queryKey: ["catalog", "en"], queryFn: async () => ["a", "b"] });
    const state = JSON.parse(JSON.stringify(dehydrate(server)));

    asBrowser();
    const browser = track(queryClientModule.createQueryClient());
    hydrate(browser, state);
    const queryFn = countingFetcher(["changed"]);
    const observer = new QueryObserver(browser, { queryKey: ["catalog", "en"], queryFn });
    const unsubscribe = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 20));
    unsubscribe();
    assert.equal(queryFn.calls, 0, "no duplicate request after hydration");
    assert.deepEqual(browser.getQueryData(["catalog", "en"]), ["a", "b"]);
  });
});

describe("cache partitions", () => {
  test("the browser client is stable within a locale and replaced when the locale changes", () => {
    asBrowser();
    const en = track(queryClientModule.getQueryClient("en"));
    assert.equal(queryClientModule.getQueryClient("en"), en);
    en.setQueryData(["catalog"], "english data");

    const tr = track(queryClientModule.getQueryClient("tr"));
    assert.notEqual(tr, en);
    assert.equal(tr.getQueryData(["catalog"]), undefined, "no data from another locale");
    assert.equal(queryClientModule.getQueryClient("tr"), tr);

    const back = track(queryClientModule.getQueryClient("en"));
    assert.notEqual(back, en, "switching back starts from an empty cache, not a stale one");
    assert.equal(back.getQueryData(["catalog"]), undefined);
  });

  test("on the server every call is a new client regardless of the partition", () => {
    asServer();
    const a = track(queryClientModule.getQueryClient("en"));
    const b = track(queryClientModule.getQueryClient("en"));
    assert.notEqual(a, b);
  });
});
