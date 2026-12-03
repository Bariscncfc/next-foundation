// Server caching: cache policies and tags, their integration with the P6 HTTP client (including the
// refusal to cache credentialed requests), and the tag/path revalidation helpers.
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { createFakeFetch, json, rejectsWithKind } from "./api-harness.mjs";
import { importSource, loadNextCacheLifeDefaults, nextCacheCalls } from "./performance-harness.mjs";

const { cacheLifetimes, cachePolicy } = await importSource("lib/cache/policies.ts");
const tags = await importSource("lib/cache/tags.ts");
const revalidate = await importSource("lib/cache/revalidate.server.ts");
const { revalidateLocalizedPath } = await importSource("i18n/cache.server.ts");
const { locales } = await importSource("i18n/config.ts");
const { createHttpClient } = await importSource("lib/api/http-client.ts");
const errors = await importSource("lib/api/errors.ts");

const BASE = "https://api.example.test";
const okFetch = () => createFakeFetch(() => json({ ok: true }));

describe("cache policies", () => {
  test("lifetimes match Next.js's built-in cacheLife profiles", () => {
    const next = loadNextCacheLifeDefaults();
    for (const [name, seconds] of Object.entries(cacheLifetimes)) {
      assert.equal(seconds, next[name], `cacheLife("${name}") revalidates after ${next[name]}s`);
    }
  });

  test("public opts in to the Data Cache with the resolved lifetime and tags", () => {
    assert.deepEqual(cachePolicy.public({ revalidate: "hours", tags: ["catalog", "catalog"] }), {
      cache: "force-cache",
      next: { revalidate: 3600, tags: ["catalog"] },
    });
    assert.deepEqual(cachePolicy.public({ revalidate: 45 }), {
      cache: "force-cache",
      next: { revalidate: 45 },
    });
    assert.deepEqual(cachePolicy.public({ revalidate: false, tags: ["cms"] }), {
      cache: "force-cache",
      next: { revalidate: false, tags: ["cms"] },
    });
  });

  test("policies are frozen so a shared constant cannot be changed by one caller", () => {
    const policy = cachePolicy.public({ revalidate: "minutes", tags: ["a"] });
    assert.ok(Object.isFrozen(policy) && Object.isFrozen(policy.next));
    assert.ok(Object.isFrozen(policy.next.tags));
    const noStore = cachePolicy.noStore();
    assert.deepEqual(noStore, { cache: "no-store", next: { revalidate: 0 } });
    assert.ok(Object.isFrozen(noStore) && Object.isFrozen(noStore.next));
  });

  test("invalid lifetimes and tags are rejected", () => {
    for (const value of [0, -1, 1.5, Number.NaN, "forever", "toString", true]) {
      assert.throws(() => cachePolicy.public({ revalidate: value }), TypeError, String(value));
    }
    assert.throws(() => cachePolicy.public({ revalidate: 60, tags: ["Bad Tag"] }), TypeError);
    const tooMany = Array.from({ length: 129 }, (_, index) => `t${index}`);
    assert.throws(() => cachePolicy.public({ revalidate: 60, tags: tooMany }), TypeError);
  });
});

describe("cache tags", () => {
  const products = tags.defineCacheTags("products");

  test("factories build hierarchical tags", () => {
    assert.equal(products.all(), "products");
    assert.equal(products.detail(42), "products:id:42");
    assert.equal(products.scoped({ locale: "tr" }), "products:locale:tr");
    assert.equal(
      products.detail("x-1", { tenant: "acme", locale: "en" }),
      "products:tenant:acme:locale:en:id:x-1",
    );
    assert.equal(tags.cacheTag("a", "b", 3), "a:b:3");
  });

  test("different tenants and locales never share a tag", () => {
    const scoped = [
      products.scoped({ tenant: "acme" }),
      products.scoped({ tenant: "globex" }),
      products.scoped({ locale: "en" }),
      products.scoped({ locale: "tr" }),
      products.scoped({ tenant: "acme", locale: "en" }),
      products.scoped({ tenant: "acme", locale: "tr" }),
    ];
    assert.equal(new Set(scoped).size, scoped.length);
  });

  test("segments cannot smuggle a separator, so scopes cannot collide", () => {
    assert.throws(() => products.scoped({ tenant: "acme:locale:tr" }), TypeError);
    assert.throws(() => products.detail("1:locale:tr"), TypeError);
    assert.throws(() => tags.defineCacheTags("products:tenant"), TypeError);
    for (const tag of ["", "Upper", "has space", "a::b", ":a", "a:", "-a", "x".repeat(257)]) {
      assert.throws(() => tags.assertCacheTag(tag), TypeError, JSON.stringify(tag));
    }
    assert.throws(() => tags.defineCacheTags("Products"), TypeError);
    tags.assertCacheTag("a".repeat(256));
  });
});

describe("policies through the P6 HTTP client", () => {
  test("the policy reaches fetch and the locale is part of the request (the cache key)", async () => {
    const fetch = okFetch();
    const api = createHttpClient({ baseUrl: BASE, fetch });
    const policy = cachePolicy.public({ revalidate: "hours", tags: ["catalog"] });
    await api.get("/catalog", { query: { locale: "en" }, ...policy });
    await api.get("/catalog", { query: { locale: "tr" }, ...policy });
    assert.equal(fetch.calls[0].init.cache, "force-cache");
    assert.deepEqual(fetch.calls[0].init.next, { revalidate: 3600, tags: ["catalog"] });
    assert.notEqual(String(fetch.calls[0].url), String(fetch.calls[1].url));
  });

  test("each policy replaces the client's caching defaults instead of conflicting with them", async () => {
    const fetch = okFetch();
    const caching = createHttpClient({
      baseUrl: BASE,
      fetch,
      cache: "force-cache",
      next: { revalidate: 60, tags: ["default"] },
    });
    await caching.get("/me", cachePolicy.noStore());
    assert.equal(fetch.calls[0].init.cache, "no-store");
    assert.deepEqual(fetch.calls[0].init.next, { revalidate: 0 });

    const uncached = createHttpClient({ baseUrl: BASE, fetch, cache: "no-store" });
    await uncached.get("/catalog", cachePolicy.public({ revalidate: "minutes" }));
    assert.equal(fetch.calls[1].init.cache, "force-cache");
    assert.deepEqual(fetch.calls[1].init.next, { revalidate: 60 });
  });

  test("credentialed requests cannot use the shared policy", async () => {
    const fetch = okFetch();
    const api = createHttpClient({ baseUrl: BASE, fetch });
    const shared = cachePolicy.public({ revalidate: "hours" });
    await rejectsWithKind(
      errors,
      api.get("/me", { headers: { authorization: "Bearer secret" }, ...shared }),
      "invalid-request",
    );
    await rejectsWithKind(
      errors,
      api.get("/me", { headers: { cookie: "session=secret" }, ...shared }),
      "invalid-request",
    );
    const hooked = createHttpClient({
      baseUrl: BASE,
      fetch,
      hooks: { beforeRequest: [({ headers }) => headers.set("cookie", "session=secret")] },
    });
    await rejectsWithKind(errors, hooked.get("/me", shared), "invalid-request");
    assert.equal(fetch.calls.length, 0, "nothing reached the network");

    await api.get("/me", { headers: { authorization: "Bearer secret" }, ...cachePolicy.noStore() });
    assert.equal(fetch.calls.length, 1);
  });
});

describe("revalidation helpers", () => {
  beforeEach(() => {
    nextCacheCalls.length = 0;
  });

  test("tags are revalidated stale-while-revalidate by default, or expired immediately", () => {
    revalidate.revalidateCacheTags(["catalog:locale:tr", "catalog:locale:tr", "catalog"]);
    revalidate.revalidateCacheTags(["catalog"], { immediate: true });
    assert.deepEqual(nextCacheCalls, [
      ["revalidateTag", "catalog:locale:tr", "max"],
      ["revalidateTag", "catalog", "max"],
      ["revalidateTag", "catalog", { expire: 0 }],
    ]);
  });

  test("an invalid tag fails before anything is revalidated", () => {
    assert.throws(() => revalidate.revalidateCacheTags(["catalog", "Bad"]), TypeError);
    assert.throws(() => revalidate.expireCacheTagsForAction(["ok", ""]), TypeError);
    assert.deepEqual(nextCacheCalls, []);
  });

  test("Server Actions expire tags with read-your-own-writes", () => {
    revalidate.expireCacheTagsForAction(["catalog", "catalog:id:1"]);
    assert.deepEqual(nextCacheCalls, [
      ["updateTag", "catalog"],
      ["updateTag", "catalog:id:1"],
    ]);
  });

  test("paths are validated and route patterns need a type", () => {
    revalidate.revalidateRoutePath("/en/products");
    revalidate.revalidateRoutePath("/[locale]/products/[id]", "page");
    assert.deepEqual(nextCacheCalls, [
      ["revalidatePath", "/en/products"],
      ["revalidatePath", "/[locale]/products/[id]", "page"],
    ]);
    for (const bad of ["products", "//evil.example", "/a?b=1", "/a#x", "/a\\b"]) {
      assert.throws(() => revalidate.revalidateRoutePath(bad), TypeError, bad);
    }
    assert.throws(() => revalidate.revalidateRoutePath("/[locale]/products"), TypeError);
    assert.equal(nextCacheCalls.length, 2);
  });

  test("a localized page is revalidated in every locale", () => {
    revalidateLocalizedPath("/products");
    assert.deepEqual(
      nextCacheCalls,
      locales.map((locale) => ["revalidatePath", `/${locale}/products`]),
    );
    assert.throws(() => revalidateLocalizedPath("/products?page=2"), TypeError);
  });
});
