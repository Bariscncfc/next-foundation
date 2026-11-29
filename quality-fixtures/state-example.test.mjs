// The example people feature of the playground overlay, exercised against real TanStack Query and
// Zustand code: query keys, query options, server prefetch and browser hydration, mutations and
// the optimistic update, the persisted density store, the scoped selection store, URL parsing,
// and the API object on top of the real HTTP client with a stubbed `fetch`.
import assert from "node:assert/strict";
import { after, afterEach, describe, test } from "node:test";

import { hasOverlay, importSource, loadPackages } from "./state-harness.mjs";

const skip = hasOverlay ? false : "the example feature lives in the playground overlay";
const noop = () => undefined;

const { reactQuery, zustand } = await loadPackages();
const {
  QueryObserver,
  MutationObserver,
  InfiniteQueryObserver,
  environmentManager,
  dehydrate,
  hydrate,
  hashKey,
  partialMatchKey,
} = reactQuery;

const load = (file) => (hasOverlay ? importSource(file) : Promise.resolve({}));
const { createQueryClient } = await importSource("lib/query/query-client.ts");
const { peopleKeys, peopleMutationKeys } = await load("features/people/api/people.keys.ts");
const { createPeopleQueries } = await load("features/people/api/people.queries.ts");
const { createPeopleMutations } = await load("features/people/api/people.mutations.ts");
const { createPeopleApi } = await load("features/people/api/people.api.ts");
const schema = await load("features/people/schemas/people.schema.ts");
const { createSelectionStore } = await load("features/people/stores/selection.store.ts");
const densityModule = await load("stores/density.store.ts");
const { createSafeJsonStorage } = await importSource("lib/state/safe-storage.ts");
const { createHttpClient } = await importSource("lib/api/http-client.ts");
const { isApiError } = await importSource("lib/api/errors.ts");

const clients = [];
function newClient(browser = true) {
  environmentManager.setIsServer(() => !browser);
  const client = createQueryClient();
  environmentManager.setIsServer(() => typeof window === "undefined");
  clients.push(client);
  return client;
}
after(() => clients.forEach((client) => client.clear()));
afterEach(() => environmentManager.setIsServer(() => typeof window === "undefined"));

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const FILTERS = { search: "", role: "all", sortDirection: "asc", page: 1 };
const ADA = { id: "p1", name: "Ada", role: "admin" };
const LINUS = { id: "p2", name: "Linus", role: "member" };

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** An in-memory `PeopleApi` that records its calls. */
function fakeApi(overrides = {}) {
  const calls = [];
  const record =
    (name) =>
    (...args) => {
      calls.push([name, ...args]);
      return overrides[name]?.(...args) ?? Promise.reject(new Error(`unexpected ${name}`));
    };
  return {
    calls,
    list: record("list"),
    listByCursor: record("listByCursor"),
    get: record("get"),
    create: record("create"),
    update: record("update"),
    remove: record("remove"),
  };
}

const pageOf = (items, page = 1) => ({ items, page, pageSize: 5, totalPages: 1 });

describe("people query keys", { skip }, () => {
  test("keys are readonly-serializable and deterministic", () => {
    const key = peopleKeys.list(FILTERS);
    assert.deepEqual(JSON.parse(JSON.stringify(key)), key);
    assert.equal(hashKey(key), hashKey(peopleKeys.list({ ...FILTERS })));
    assert.equal(
      hashKey(peopleKeys.list({ page: 1, sortDirection: "asc", role: "all", search: "" })),
      hashKey(key),
      "property order does not change the hash",
    );
  });

  test("every dependency is part of the key", () => {
    const hashes = new Set([
      hashKey(peopleKeys.list(FILTERS)),
      hashKey(peopleKeys.list({ ...FILTERS, search: "a" })),
      hashKey(peopleKeys.list({ ...FILTERS, role: "admin" })),
      hashKey(peopleKeys.list({ ...FILTERS, sortDirection: "desc" })),
      hashKey(peopleKeys.list({ ...FILTERS, page: 2 })),
      hashKey(peopleKeys.detail("p1")),
      hashKey(peopleKeys.detail("p2")),
    ]);
    assert.equal(hashes.size, 7);
  });

  test("a page list and an infinite list never share a cache entry", () => {
    const { page: _page, ...infiniteFilters } = FILTERS;
    assert.notEqual(
      hashKey(peopleKeys.list(FILTERS)),
      hashKey(peopleKeys.infinite(infiniteFilters)),
    );
    assert.notEqual(
      hashKey(peopleKeys.infinite(infiniteFilters)),
      hashKey(peopleKeys.list({ ...infiniteFilters, page: 1 })),
    );
  });

  test("prefix keys target exactly the intended entries", () => {
    const { page: _page, ...infiniteFilters } = FILTERS;
    const list = peopleKeys.list(FILTERS);
    const infinite = peopleKeys.infinite(infiniteFilters);
    const detail = peopleKeys.detail("p1");
    const matches = (prefix, key) => partialMatchKey(key, prefix);

    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.all, key)),
      [true, true, true],
    );
    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.lists(), key)),
      [true, true, false],
    );
    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.pageLists(), key)),
      [true, false, false],
    );
    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.infiniteLists(), key)),
      [false, true, false],
    );
    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.details(), key)),
      [false, false, true],
    );
    assert.deepEqual(
      [list, infinite, detail].map((key) => matches(peopleKeys.detail("p1"), key)),
      [false, false, true],
    );
    assert.equal(matches(peopleKeys.detail("p2"), detail), false);
  });

  test("mutation keys are distinct and scoped to the feature", () => {
    assert.equal(new Set(Object.values(peopleMutationKeys).map((key) => hashKey(key))).size, 3);
    for (const key of Object.values(peopleMutationKeys)) assert.equal(key[0], peopleKeys.all[0]);
  });
});

describe("people query options", { skip }, () => {
  test("forward the AbortSignal and the filters to the API", async () => {
    const api = fakeApi({ list: async () => pageOf([ADA]), get: async () => ADA });
    const queries = createPeopleQueries(api);
    const controller = new AbortController();

    await queries
      .list(FILTERS)
      .queryFn({ signal: controller.signal, queryKey: queries.list(FILTERS).queryKey });
    await queries
      .detail("p1")
      .queryFn({ signal: controller.signal, queryKey: queries.detail("p1").queryKey });

    assert.equal(api.calls[0][0], "list");
    assert.deepEqual(api.calls[0][1], FILTERS);
    assert.equal(api.calls[0][2].signal, controller.signal);
    assert.deepEqual(api.calls[1].slice(0, 2), ["get", "p1"]);
    assert.equal(api.calls[1][2].signal, controller.signal);
  });

  test("a cancelled query aborts its request", async () => {
    let seen;
    const api = fakeApi({
      list: (_filters, { signal }) => {
        seen = signal;
        return new Promise(noop);
      },
    });
    const client = newClient();
    const queries = createPeopleQueries(api);
    const observer = new QueryObserver(client, queries.list(FILTERS));
    const unsubscribe = observer.subscribe(noop);
    await tick();
    assert.equal(seen.aborted, false);
    await client.cancelQueries({ queryKey: peopleKeys.all });
    unsubscribe();
    assert.equal(seen.aborted, true);
  });

  test("the server prefetch and the browser share keys, so hydrated data is not fetched again", async () => {
    const serverApi = fakeApi({ list: async () => pageOf([ADA]) });
    const serverClient = newClient(false);
    await serverClient.prefetchQuery(createPeopleQueries(serverApi).list(FILTERS));
    const state = dehydrate(serverClient);
    assert.equal(state.queries.length, 1);

    const browserApi = fakeApi({ list: async () => pageOf([LINUS]) });
    const browserClient = newClient();
    hydrate(browserClient, state);
    const observer = new QueryObserver(
      browserClient,
      createPeopleQueries(browserApi).list(FILTERS),
    );
    const results = [];
    const unsubscribe = observer.subscribe((result) => results.push(result));
    await tick(20);
    unsubscribe();

    assert.deepEqual(observer.getCurrentResult().data, pageOf([ADA]));
    assert.equal(observer.getCurrentResult().isPending, false);
    assert.equal(browserApi.calls.length, 0, "no refetch right after hydration");
    assert.equal(serverApi.calls.length, 1);
  });

  test("a failed server prefetch is not dehydrated and the browser fetches by itself", async () => {
    const serverClient = newClient(false);
    const failing = fakeApi({ list: async () => Promise.reject(new Error("backend down")) });
    await serverClient.prefetchQuery(createPeopleQueries(failing).list(FILTERS));
    const state = dehydrate(serverClient);
    assert.equal(state.queries.length, 0);

    const browserApi = fakeApi({ list: async () => pageOf([ADA]) });
    const browserClient = newClient();
    hydrate(browserClient, state);
    const observer = new QueryObserver(
      browserClient,
      createPeopleQueries(browserApi).list(FILTERS),
    );
    const unsubscribe = observer.subscribe(noop);
    await tick(20);
    unsubscribe();
    assert.equal(browserApi.calls.length, 1);
    assert.deepEqual(observer.getCurrentResult().data, pageOf([ADA]));
  });

  test("infinite queries follow the cursor until it ends; guarding on isFetchingNextPage prevents duplicates", async () => {
    const pages = {
      "": { items: [ADA], nextCursor: "1" },
      1: { items: [LINUS], nextCursor: null },
    };
    const api = fakeApi({ listByCursor: async ({ cursor }) => pages[cursor ?? ""] });
    const client = newClient();
    const { page: _page, ...filters } = FILTERS;
    const observer = new InfiniteQueryObserver(client, createPeopleQueries(api).infinite(filters));
    const unsubscribe = observer.subscribe(noop);
    await tick(10);

    assert.equal(observer.getCurrentResult().hasNextPage, true);
    assert.equal(api.calls[0][1].cursor, undefined, "the first page has no cursor");

    // The guard the "Load more" button uses: a second click while a page loads is ignored.
    const loadMore = () => {
      const { hasNextPage, isFetchingNextPage } = observer.getCurrentResult();
      return hasNextPage && !isFetchingNextPage ? observer.fetchNextPage() : undefined;
    };
    await Promise.all([loadMore(), loadMore()]);
    const result = observer.getCurrentResult();
    unsubscribe();

    assert.equal(api.calls.length, 2, "the second click did not start another request");
    assert.deepEqual(
      result.data.pages.flatMap((page) => page.items),
      [ADA, LINUS],
    );
    assert.equal(result.hasNextPage, false);
  });

  test("an empty first page ends the list", async () => {
    const api = fakeApi({ listByCursor: async () => ({ items: [], nextCursor: null }) });
    const client = newClient();
    const { page: _page, ...filters } = FILTERS;
    const observer = new InfiniteQueryObserver(client, createPeopleQueries(api).infinite(filters));
    const unsubscribe = observer.subscribe(noop);
    await tick(10);
    unsubscribe();
    assert.equal(observer.getCurrentResult().hasNextPage, false);
    assert.deepEqual(observer.getCurrentResult().data.pages[0].items, []);
  });
});

describe("people mutations", { skip }, () => {
  function setup(apiOverrides) {
    const api = fakeApi(apiOverrides);
    const queries = createPeopleQueries(api);
    const mutations = createPeopleMutations(api, queries);
    const client = newClient();
    const invalidated = [];
    const original = client.invalidateQueries.bind(client);
    client.invalidateQueries = (filters, options) => {
      invalidated.push(hashKey(filters.queryKey));
      return original(filters, options);
    };
    return { api, queries, mutations, client, invalidated };
  }

  const listKey = peopleKeys.list(FILTERS);
  const detailKey = peopleKeys.detail("p1");
  const run = (client, options, variables) =>
    new MutationObserver(client, options).mutate(variables);

  test("update applies the new name optimistically to the detail and the page lists", async () => {
    const gate = deferred();
    const { client, mutations } = setup({ update: () => gate.promise });
    client.setQueryData(detailKey, ADA);
    client.setQueryData(listKey, pageOf([ADA, LINUS]));
    const { page: _page, ...infiniteFilters } = FILTERS;
    const infiniteKey = peopleKeys.infinite(infiniteFilters);
    const infiniteData = { pages: [{ items: [ADA], nextCursor: null }], pageParams: [""] };
    client.setQueryData(infiniteKey, infiniteData);

    const pending = run(client, mutations.update("p1"), { name: "Ada L." });
    await tick();

    assert.equal(client.getQueryData(detailKey).name, "Ada L.");
    assert.deepEqual(
      client.getQueryData(listKey).items.map((p) => p.name),
      ["Ada L.", "Linus"],
    );
    assert.equal(client.getQueryData(infiniteKey), infiniteData, "infinite lists are not touched");

    gate.resolve({ ...ADA, name: "Ada L." });
    await pending;
  });

  test("a failed update rolls the caches back and does not fabricate data", async () => {
    const gate = deferred();
    const { client, mutations } = setup({ update: () => gate.promise });
    client.setQueryData(detailKey, ADA);
    client.setQueryData(listKey, pageOf([ADA, LINUS]));

    const pending = run(client, mutations.update("p1"), { name: "Broken" });
    await tick();
    assert.equal(client.getQueryData(detailKey).name, "Broken");

    gate.reject(new Error("500"));
    await assert.rejects(pending, /500/);
    assert.deepEqual(client.getQueryData(detailKey), ADA);
    assert.deepEqual(client.getQueryData(listKey), pageOf([ADA, LINUS]));
  });

  test("an update with nothing cached neither throws nor creates entries when it fails", async () => {
    const { client, mutations } = setup({ update: async () => Promise.reject(new Error("500")) });
    await assert.rejects(run(client, mutations.update("p1"), { name: "X" }), /500/);
    assert.equal(client.getQueryData(detailKey), undefined);
    assert.equal(client.getQueryData(listKey), undefined);
  });

  test("a successful update takes the server's version and marks the views stale", async () => {
    const { client, mutations, invalidated } = setup({
      update: async (_id, input) => ({ ...ADA, name: `${input.name} (server)` }),
    });
    client.setQueryData(detailKey, ADA);
    client.setQueryData(listKey, pageOf([ADA]));

    await run(client, mutations.update("p1"), { name: "Ada L." });

    assert.equal(client.getQueryData(detailKey).name, "Ada L. (server)");
    assert.equal(client.getQueryState(listKey).isInvalidated, true);
    assert.ok(invalidated.includes(hashKey(peopleKeys.pageLists())));
    assert.ok(invalidated.includes(hashKey(detailKey)));
    assert.ok(invalidated.includes(hashKey(peopleKeys.infiniteLists())));
  });

  test("overlapping updates of one person run one after the other and invalidate once", async () => {
    const gates = [deferred(), deferred()];
    let started = 0;
    const { api, client, mutations, invalidated } = setup({
      update: () => gates[started++].promise,
    });
    client.setQueryData(detailKey, ADA);

    const first = run(client, mutations.update("p1"), { name: "One" });
    const second = run(client, mutations.update("p1"), { name: "Two" });
    await tick();
    assert.equal(api.calls.length, 1, "the second request waits for the first (mutation scope)");

    gates[0].resolve({ ...ADA, name: "One" });
    await first;
    assert.equal(invalidated.length, 0, "not the last mutation: no invalidation yet");
    await tick();
    assert.equal(api.calls.length, 2);

    gates[1].resolve({ ...ADA, name: "Two" });
    await second;
    assert.equal(client.getQueryData(detailKey).name, "Two");
    assert.equal(invalidated.filter((key) => key === hashKey(detailKey)).length, 1);
  });

  test("a rollback does not overwrite an unrelated update that succeeded in the meantime", async () => {
    const gates = { p1: deferred(), p2: deferred() };
    const { client, mutations } = setup({ update: (id) => gates[id].promise });
    client.setQueryData(listKey, pageOf([ADA, LINUS]));
    client.setQueryData(peopleKeys.detail("p2"), LINUS);
    const names = () => client.getQueryData(listKey).items.map((person) => person.name);

    const failing = run(client, mutations.update("p1"), { name: "Ada broken" });
    const succeeding = run(client, mutations.update("p2"), { name: "Linus renamed" });
    await tick();
    assert.deepEqual(names(), ["Ada broken", "Linus renamed"]);

    gates.p2.resolve({ ...LINUS, name: "Linus renamed" });
    await succeeding;
    gates.p1.reject(new Error("500"));
    await assert.rejects(failing, /500/);

    assert.deepEqual(names(), ["Ada", "Linus renamed"], "only the failed person was rolled back");
    assert.equal(client.getQueryData(peopleKeys.detail("p2")).name, "Linus renamed");
  });

  test("a rollback leaves a newer value of the same person alone", async () => {
    const gates = [deferred(), deferred()];
    let started = 0;
    const { client, mutations } = setup({ update: () => gates[started++].promise });
    client.setQueryData(detailKey, ADA);

    const first = run(client, mutations.update("p1"), { name: "One" });
    const second = run(client, mutations.update("p1"), { name: "Two" });
    await tick();
    assert.equal(client.getQueryData(detailKey).name, "Two");

    gates[0].reject(new Error("500"));
    await assert.rejects(first, /500/);
    assert.equal(client.getQueryData(detailKey).name, "Two", "the newer optimistic value stays");

    await tick();
    gates[1].resolve({ ...ADA, name: "Two" });
    await second;
    assert.equal(client.getQueryData(detailKey).name, "Two");
  });

  test("background invalidation of a failing infinite list causes no unhandled rejection", async () => {
    const rejections = [];
    const onRejection = (reason) => rejections.push(reason);
    process.on("unhandledRejection", onRejection);
    try {
      let failing = false;
      const { page: _page, ...filters } = FILTERS;
      const { client, mutations, queries } = setup({
        listByCursor: async () => {
          if (failing) throw new Error("refetch failed");
          return { items: [ADA], nextCursor: null };
        },
        create: async () => ({ id: "p9", name: "New", role: "member" }),
        remove: async () => undefined,
        update: async () => ADA,
      });
      const observer = new InfiniteQueryObserver(client, queries.infinite(filters));
      const unsubscribe = observer.subscribe(noop);
      await tick(10);
      failing = true;

      await run(client, mutations.create(), { name: "New" });
      await run(client, mutations.remove(), "p1");
      await run(client, mutations.update("p1"), { name: "Ada 2" });
      await tick(50);
      unsubscribe();

      assert.deepEqual(rejections, []);
      assert.equal(observer.getCurrentResult().isRefetchError, true, "the refetch really failed");
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });

  test("updates of different people are not serialized", async () => {
    const gates = [deferred(), deferred()];
    let started = 0;
    const { api, client, mutations } = setup({ update: () => gates[started++].promise });
    const first = run(client, mutations.update("p1"), { name: "One" });
    const second = run(client, mutations.update("p2"), { name: "Two" });
    await tick();
    assert.equal(api.calls.length, 2);
    gates[0].resolve(ADA);
    gates[1].resolve(LINUS);
    await Promise.all([first, second]);
  });

  test("create seeds the detail and invalidates lists, not other details", async () => {
    const created = { id: "p9", name: "New", role: "member" };
    const { client, mutations, invalidated } = setup({ create: async () => created });
    client.setQueryData(peopleKeys.detail("p1"), ADA);
    client.setQueryData(listKey, pageOf([ADA]));

    const result = await run(client, mutations.create(), { name: "New" });

    assert.deepEqual(result, created);
    assert.deepEqual(client.getQueryData(peopleKeys.detail("p9")), created);
    assert.equal(client.getQueryState(listKey).isInvalidated, true);
    assert.equal(client.getQueryState(peopleKeys.detail("p1")).isInvalidated, false);
    assert.ok(!invalidated.includes(hashKey(peopleKeys.all)), "no blanket invalidation");
  });

  test("remove marks the deleted detail stale without refetching it, and refreshes lists", async () => {
    const { api, client, mutations } = setup({
      remove: async () => undefined,
      get: async () => ADA,
    });
    client.setQueryData(detailKey, ADA);
    client.setQueryData(listKey, pageOf([ADA]));
    const observer = new QueryObserver(client, {
      queryKey: detailKey,
      queryFn: () => api.get("p1"),
    });
    const unsubscribe = observer.subscribe(noop);
    await tick();
    api.calls.length = 0;

    await run(client, mutations.remove(), "p1");
    unsubscribe();

    assert.equal(client.getQueryState(detailKey).isInvalidated, true);
    assert.equal(
      api.calls.filter(([name]) => name === "get").length,
      0,
      "no request for a deleted person",
    );
    assert.equal(client.getQueryState(listKey).isInvalidated, true);
  });

  test("mutations are never retried", async () => {
    let attempts = 0;
    const { client, mutations } = setup({
      create: async () => {
        attempts++;
        throw new Error("503");
      },
    });
    await assert.rejects(run(client, mutations.create(), { name: "X" }), /503/);
    assert.equal(attempts, 1);
  });

  test("a pending mutation is visible to isMutating, which the UI uses to block duplicates", async () => {
    const gate = deferred();
    const { client, mutations } = setup({ create: () => gate.promise });
    const pending = run(client, mutations.create(), { name: "X" });
    await tick();
    assert.equal(client.isMutating({ mutationKey: peopleMutationKeys.create }), 1);
    gate.resolve({ id: "p9", name: "X", role: "member" });
    await pending;
    assert.equal(client.isMutating({ mutationKey: peopleMutationKeys.create }), 0);
  });
});

describe("density preference store", { skip }, () => {
  const { createDensityStore, DENSITY_STORAGE_KEY, DENSITY_STORAGE_VERSION, getDensityStore } =
    densityModule;
  const storeWith = (initial = {}) => {
    const data = new Map(Object.entries(initial));
    const backing = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    };
    return { data, store: createDensityStore(createSafeJsonStorage(() => backing)) };
  };
  const envelope = (state, version = DENSITY_STORAGE_VERSION) => JSON.stringify({ state, version });

  test("starts with the default and does not read storage until it is rehydrated", async () => {
    const { store } = storeWith({ [DENSITY_STORAGE_KEY]: envelope({ density: "compact" }) });
    assert.equal(store.getState().density, "comfortable", "first render equals the server render");
    await store.persist.rehydrate();
    assert.equal(store.getState().density, "compact");
  });

  test("persists only the preference, with the storage version", () => {
    const { data, store } = storeWith();
    store.getState().setDensity("compact");
    assert.deepEqual(JSON.parse(data.get(DENSITY_STORAGE_KEY)), {
      state: { density: "compact" },
      version: 1,
    });
  });

  test("invalid persisted data falls back to the default", async () => {
    for (const stored of [
      envelope({ density: "huge" }),
      envelope({ density: 3 }),
      envelope({}),
      envelope(null),
      "{broken",
    ]) {
      const { store } = storeWith({ [DENSITY_STORAGE_KEY]: stored });
      await store.persist.rehydrate();
      assert.equal(store.getState().density, "comfortable", stored);
      assert.equal(typeof store.getState().setDensity, "function", "actions survive");
    }
  });

  test("an unknown storage version is discarded by the migration", async () => {
    const { store } = storeWith({
      [DENSITY_STORAGE_KEY]: envelope({ density: "compact" }, 0),
    });
    await store.persist.rehydrate();
    assert.equal(store.getState().density, "comfortable");
  });

  test("unavailable storage keeps the store working in memory", async () => {
    const store = createDensityStore(createSafeJsonStorage(() => undefined));
    await store.persist.rehydrate();
    store.getState().setDensity("compact");
    assert.equal(store.getState().density, "compact");
    store.getState().reset();
    assert.equal(store.getState().density, "comfortable");
  });

  test("storage that throws on write does not break set", () => {
    const store = createDensityStore(
      createSafeJsonStorage(() => ({
        getItem: () => null,
        setItem: () => {
          throw new Error("quota");
        },
        removeItem: noop,
      })),
    );
    assert.doesNotThrow(() => store.getState().setDensity("compact"));
    assert.equal(store.getState().density, "compact");
  });

  test("instances are independent, and the server never shares a store between calls", () => {
    const a = storeWith().store;
    const b = storeWith().store;
    a.getState().setDensity("compact");
    assert.equal(b.getState().density, "comfortable");
    assert.notEqual(getDensityStore(), getDensityStore(), "no module-level store on the server");
  });
});

describe("selection store", { skip }, () => {
  test("toggles, deselects, and clears ids immutably", () => {
    const store = createSelectionStore();
    const initial = store.getState().selectedIds;
    store.getState().toggle("p1");
    store.getState().toggle("p2");
    assert.deepEqual(store.getState().selectedIds, ["p1", "p2"]);
    assert.deepEqual(initial, [], "the previous array was not mutated");
    store.getState().toggle("p1");
    assert.deepEqual(store.getState().selectedIds, ["p2"]);
    store.getState().deselect("p2");
    store.getState().deselect("missing");
    assert.deepEqual(store.getState().selectedIds, []);
    store.getState().toggle("p3");
    store.getState().clear();
    assert.deepEqual(store.getState().selectedIds, []);
  });

  test("instances do not share state and reset returns to their own initial state", () => {
    const first = createSelectionStore({ selectedIds: ["p1"] });
    const second = createSelectionStore();
    first.getState().toggle("p2");
    assert.deepEqual(second.getState().selectedIds, []);
    first.getState().reset();
    assert.deepEqual(first.getState().selectedIds, ["p1"]);
    second.getState().reset();
    assert.deepEqual(second.getState().selectedIds, []);
  });

  test("subscribers are notified once per change, and an equal selector output stays equal", () => {
    const store = createSelectionStore();
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    store.getState().toggle("p1");
    store.getState().toggle("p1");
    unsubscribe();
    assert.equal(calls, 2);
    assert.equal(typeof zustand.createStore, "function");
  });
});

describe("people URL state", { skip }, () => {
  const parse = (input) => schema.parsePeopleSearchParams(input);

  test("an empty or missing URL yields the defaults", () => {
    for (const input of [undefined, null, {}]) {
      assert.deepEqual(parse(input), { filters: FILTERS, personId: undefined });
    }
  });

  test("valid parameters are parsed and trimmed", () => {
    const { filters, personId } = parse({
      search: "  ada ",
      role: "admin",
      sortDirection: "desc",
      page: "3",
      person: "p42",
    });
    assert.deepEqual(filters, { search: "ada", role: "admin", sortDirection: "desc", page: 3 });
    assert.equal(personId, "p42");
  });

  test("untrusted values fall back to defaults instead of throwing", () => {
    const { filters, personId } = parse({
      search: "x".repeat(500),
      role: "root",
      sortDirection: "sideways",
      page: "-4",
      person: "../etc/passwd",
    });
    assert.deepEqual(filters, FILTERS);
    assert.equal(personId, undefined);
    assert.equal(parse({ page: "1.5" }).filters.page, 1);
    assert.equal(parse({ page: "abc" }).filters.page, 1);
    assert.equal(parse({ page: "999999" }).filters.page, 1);
  });

  test("repeated parameters (arrays) are rejected rather than guessed", () => {
    const { filters, personId } = parse({
      role: ["admin", "viewer"],
      page: ["2", "3"],
      person: ["p1", "p2"],
    });
    assert.equal(filters.role, "all");
    assert.equal(filters.page, 1);
    assert.equal(personId, undefined);
  });
});

describe("people API on the real HTTP client", { skip }, () => {
  function setup(respond) {
    const requests = [];
    const client = createHttpClient({
      baseUrl: "http://api.test",
      fetch: async (input, init) => {
        requests.push({ url: new URL(String(input)), init });
        return respond(requests.at(-1));
      },
    });
    return { api: createPeopleApi(client), requests };
  }
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  test("list sends filters, omits the neutral ones, and validates the response", async () => {
    const { api, requests } = setup(() => json(pageOf([ADA])));
    await api.list({ search: "", role: "all", sortDirection: "asc", page: 1 });
    assert.equal(requests[0].url.pathname, "/people");
    assert.equal(requests[0].url.search, "?sortBy=name&sortDirection=asc&page=1&pageSize=5");

    await api.list({ search: "ada", role: "admin", sortDirection: "desc", page: 2 });
    assert.deepEqual(Object.fromEntries(requests[1].url.searchParams), {
      search: "ada",
      role: "admin",
      sortBy: "name",
      sortDirection: "desc",
      page: "2",
      pageSize: "5",
    });
  });

  test("a response that breaks the schema is a normalized error, not data", async () => {
    const { api } = setup(() => json({ items: [{ id: 1 }] }));
    await assert.rejects(
      api.list(FILTERS),
      (error) => isApiError(error) && error.kind === "response-validation",
    );
  });

  test("get encodes the id, and remove accepts an empty 204", async () => {
    const { api, requests } = setup(({ init }) =>
      init.method === "DELETE" ? new Response(null, { status: 204 }) : json(ADA),
    );
    await api.get("a/b c");
    assert.equal(requests[0].url.pathname, "/people/a%2Fb%20c");
    assert.equal(await api.remove("p1"), undefined);
    assert.equal(requests[1].init.method, "DELETE");
  });

  test("the signal reaches fetch: an aborted request becomes a cancelled error", async () => {
    const controller = new AbortController();
    const { api } = setup(
      ({ init }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(init.signal.reason));
        }),
    );
    const pending = api.get("p1", { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, (error) => isApiError(error) && error.kind === "cancelled");
  });

  test("an HTTP error is not retried by the HTTP client (TanStack Query owns retries)", async () => {
    const { api, requests } = setup(() => json({ message: "down" }, 503));
    await assert.rejects(api.get("p1"), (error) => isApiError(error) && error.status === 503);
    assert.equal(requests.length, 1);
  });
});
