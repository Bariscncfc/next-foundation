// Zustand support code and URL state helpers of the template: the persistence storage that must
// never throw, and the pure search-param helpers.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./state-harness.mjs";

const { createSafeJsonStorage } = await importSource("lib/state/safe-storage.ts");
const { applySearchParamUpdates, buildHref, toSearchParamsRecord } =
  await importSource("utils/search-params.ts");

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe("safe persistence storage", () => {
  test("round-trips a persisted envelope as JSON", () => {
    const backing = memoryStorage();
    const storage = createSafeJsonStorage(() => backing);
    storage.setItem("k", { state: { density: "compact" }, version: 2 });
    assert.equal(backing.data.get("k"), '{"state":{"density":"compact"},"version":2}');
    assert.deepEqual(storage.getItem("k"), { state: { density: "compact" }, version: 2 });
    storage.removeItem("k");
    assert.equal(storage.getItem("k"), null);
  });

  test("has nothing to read and nothing to write when storage does not exist (server)", () => {
    const storage = createSafeJsonStorage(() => undefined);
    assert.equal(storage.getItem("k"), null);
    assert.doesNotThrow(() => storage.setItem("k", { state: {}, version: 0 }));
    assert.doesNotThrow(() => storage.removeItem("k"));
  });

  test("the default resolver is safe without a window", () => {
    const storage = createSafeJsonStorage();
    assert.equal(storage.getItem("k"), null);
    assert.doesNotThrow(() => storage.setItem("k", { state: {}, version: 0 }));
  });

  test("corrupt JSON and values that are not an envelope read as empty", () => {
    for (const raw of ["{not json", "42", "null", '"text"', '{"version":1}', "[]"]) {
      const storage = createSafeJsonStorage(() => memoryStorage({ k: raw }));
      assert.equal(storage.getItem("k"), null, raw);
    }
  });

  test("a storage that throws (blocked cookies, quota) never throws to the caller", () => {
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    const storage = createSafeJsonStorage(() => throwing);
    assert.equal(storage.getItem("k"), null);
    assert.doesNotThrow(() => storage.setItem("k", { state: {}, version: 0 }));
    assert.doesNotThrow(() => storage.removeItem("k"));
  });

  test("a resolver that throws (accessing localStorage can throw) is handled", () => {
    const storage = createSafeJsonStorage(() => {
      throw new Error("SecurityError");
    });
    assert.equal(storage.getItem("k"), null);
    assert.doesNotThrow(() => storage.setItem("k", { state: {}, version: 0 }));
  });
});

describe("applySearchParamUpdates", () => {
  test("changes the named parameters and keeps every other one", () => {
    const next = applySearchParamUpdates("?q=ada&tab=a&page=3", { page: 1, sort: "desc" });
    assert.equal(next.toString(), "q=ada&tab=a&page=1&sort=desc");
  });

  test("null, undefined, empty string, and empty array remove a parameter", () => {
    const current = "a=1&b=2&c=3&d=4&keep=yes";
    const next = applySearchParamUpdates(current, { a: null, b: undefined, c: "", d: [] });
    assert.equal(next.toString(), "keep=yes");
  });

  test("replaces repeated values instead of appending to them", () => {
    assert.equal(applySearchParamUpdates("t=a&t=b", { t: "c" }).toString(), "t=c");
    assert.equal(applySearchParamUpdates("t=a", { t: ["x", "y"] }).toString(), "t=x&t=y");
  });

  test("serializes numbers and booleans and does not mutate its input", () => {
    const current = new URLSearchParams("a=1");
    const next = applySearchParamUpdates(current, { n: 0, flag: false });
    assert.equal(next.toString(), "a=1&n=0&flag=false");
    assert.equal(current.toString(), "a=1");
  });

  test("encodes special characters", () => {
    const next = applySearchParamUpdates("", { q: "a&b=c d" });
    assert.equal(next.get("q"), "a&b=c d");
    assert.equal(next.toString(), "q=a%26b%3Dc+d");
  });
});

describe("toSearchParamsRecord and buildHref", () => {
  test("maps single keys to strings and repeated keys to arrays", () => {
    const record = toSearchParamsRecord(new URLSearchParams("a=1&t=x&t=y&empty="));
    assert.deepEqual(record, { a: "1", t: ["x", "y"], empty: "" });
  });

  test("buildHref appends the query only when there is one", () => {
    assert.equal(buildHref("/x", new URLSearchParams()), "/x");
    assert.equal(buildHref("/x", new URLSearchParams("a=1")), "/x?a=1");
  });
});
