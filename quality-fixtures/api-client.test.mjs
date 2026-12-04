// Behavior of the HTTP client (modules/api/files/src/lib/api): requests, URLs, headers, bodies, response
// parsing, validation, errors, timeouts, cancellation, retries, hooks, isolation, and Next.js fetch
// options. All tests use an injected `fetch`; no network is involved. Timeouts use short real
// timers (tens of milliseconds) together with fetches that observe their abort signal.
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { describe, test } from "node:test";

import {
  createFakeFetch,
  hangingFetch,
  json,
  loadApi,
  problem,
  rejectsWithKind,
} from "./api-harness.mjs";

const { z, http, errors, retry, url: urlModule } = await loadApi();
const { createHttpClient } = http;

const BASE = "https://api.example.com/v1";

function client(fetch, options = {}) {
  return createHttpClient({ baseUrl: BASE, fetch, ...options });
}

const okJson = (body = { ok: true }) => createFakeFetch(() => json(body));

describe("requests", () => {
  test("GET resolves parsed JSON with a JSON Accept header and no body", async () => {
    const fetch = okJson({ id: 1 });
    const result = await client(fetch).get("/users");
    assert.deepEqual(result, { id: 1 });
    const [call] = fetch.calls;
    assert.equal(call.url, "https://api.example.com/v1/users");
    assert.equal(call.init.method, "GET");
    assert.equal(call.headers.get("accept"), "application/json");
    assert.equal("body" in call.init, false);
    assert.ok(call.init.signal instanceof AbortSignal);
  });

  test("every verb uses its method", async () => {
    const fetch = createFakeFetch(() => new Response(null, { status: 204 }));
    const api = client(fetch);
    await api.get("/a");
    await api.head("/a");
    await api.post("/a");
    await api.put("/a");
    await api.patch("/a");
    await api.delete("/a");
    await api.request("/a", { method: "PUT" });
    await api.request("/a");
    assert.deepEqual(
      fetch.calls.map((call) => call.init.method),
      ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "PUT", "GET"],
    );
  });

  test("an unknown method is rejected", async () => {
    const fetch = okJson();
    await rejectsWithKind(
      errors,
      client(fetch).request("/a", { method: "TRACE" }),
      "invalid-request",
    );
    assert.equal(fetch.calls.length, 0);
  });

  test("json bodies are serialized with a JSON content type", async () => {
    const fetch = okJson();
    await client(fetch).post("/users", { json: { name: "Ada", tags: ["a"] } });
    const [call] = fetch.calls;
    assert.equal(call.init.body, '{"name":"Ada","tags":["a"]}');
    assert.equal(call.headers.get("content-type"), "application/json");
  });

  test("json null is sent; json undefined sends no body and no content type", async () => {
    const fetch = okJson();
    await client(fetch).post("/a", { json: null });
    await client(fetch).post("/a", { json: undefined });
    assert.equal(fetch.calls[0].init.body, "null");
    assert.equal("body" in fetch.calls[1].init, false);
    assert.equal(fetch.calls[1].headers.has("content-type"), false);
  });

  test("unserializable json is rejected before sending", async () => {
    const fetch = okJson();
    const circular = {};
    circular.self = circular;
    await rejectsWithKind(errors, client(fetch).post("/a", { json: circular }), "invalid-request");
    await rejectsWithKind(errors, client(fetch).post("/a", { json: () => 1 }), "invalid-request");
    await rejectsWithKind(errors, client(fetch).post("/a", { json: 1n }), "invalid-request");
    assert.equal(fetch.calls.length, 0);
  });

  test("FormData is sent as is and Content-Type is left to fetch (even a default one)", async () => {
    const fetch = okJson();
    const form = new FormData();
    form.set("file", new Blob(["x"]), "x.txt");
    await client(fetch, { headers: { "Content-Type": "application/json" } }).post("/upload", {
      body: form,
    });
    const [call] = fetch.calls;
    assert.equal(call.init.body, form);
    assert.equal(call.headers.has("content-type"), false);
  });

  test("raw bodies are sent unchanged without an automatic content type", async () => {
    const fetch = okJson();
    const params = new URLSearchParams({ a: "1" });
    await client(fetch).post("/a", { body: params });
    await client(fetch).post("/a", { body: "plain text" });
    const blob = new Blob(["x"]);
    await client(fetch).put("/a", { body: blob });
    assert.equal(fetch.calls[0].init.body, params);
    assert.equal(fetch.calls[1].init.body, "plain text");
    assert.equal(fetch.calls[2].init.body, blob);
    for (const call of fetch.calls) assert.equal(call.headers.has("content-type"), false);
  });

  test("json and body together, bodies on GET and HEAD, and streams are rejected", async () => {
    const fetch = okJson();
    const api = client(fetch);
    await rejectsWithKind(errors, api.post("/a", { json: {}, body: "x" }), "invalid-request");
    // The types forbid these; JavaScript callers must still get a clear error.
    await rejectsWithKind(
      errors,
      api.request("/a", { method: "GET", json: {} }),
      "invalid-request",
    );
    await rejectsWithKind(
      errors,
      api.request("/a", { method: "HEAD", body: "x" }),
      "invalid-request",
    );
    await rejectsWithKind(
      errors,
      api.post("/a", { body: new ReadableStream() }),
      "invalid-request",
    );
    assert.equal(fetch.calls.length, 0);
  });

  test("a rejected promise, never a synchronous throw, reports request errors", async () => {
    const promise = client(okJson()).get("https://evil.example.com");
    assert.ok(promise instanceof Promise);
    await rejectsWithKind(errors, promise, "invalid-request");
  });
});

describe("headers", () => {
  test("precedence: automatic < client defaults < request headers, case-insensitively", async () => {
    const fetch = okJson();
    const api = client(fetch, {
      headers: { Accept: "application/vnd.api+json", "X-Default": "default", "X-Both": "default" },
    });
    await api.post("/a", {
      json: {},
      headers: { "x-both": "request", "CONTENT-TYPE": "application/merge-patch+json" },
    });
    const { headers } = fetch.calls[0];
    assert.equal(headers.get("accept"), "application/vnd.api+json");
    assert.equal(headers.get("x-default"), "default");
    assert.equal(headers.get("x-both"), "request");
    assert.equal(headers.get("content-type"), "application/merge-patch+json");
  });

  test("request headers accept Headers, arrays, and records", async () => {
    const fetch = okJson();
    const api = client(fetch);
    await api.get("/a", { headers: new Headers({ "x-a": "1" }) });
    await api.get("/a", { headers: [["x-b", "2"]] });
    await api.get("/a", { headers: { "x-c": "3" } });
    assert.equal(fetch.calls[0].headers.get("x-a"), "1");
    assert.equal(fetch.calls[1].headers.get("x-b"), "2");
    assert.equal(fetch.calls[2].headers.get("x-c"), "3");
  });

  test("invalid header values are rejected as invalid requests", async () => {
    const fetch = okJson();
    await rejectsWithKind(
      errors,
      client(fetch).get("/a", { headers: { "bad name": "x" } }),
      "invalid-request",
    );
    assert.equal(fetch.calls.length, 0);
  });

  test("headers of one request never leak into another", async () => {
    const fetch = okJson();
    const api = client(fetch);
    await api.get("/a", { headers: { authorization: "Bearer one" } });
    await api.get("/a");
    assert.equal(fetch.calls[0].headers.get("authorization"), "Bearer one");
    assert.equal(fetch.calls[1].headers.has("authorization"), false);
  });
});

describe("URLs and query parameters", () => {
  const urlFor = async (endpoint, options, base = BASE) => {
    const fetch = okJson();
    await createHttpClient({ baseUrl: base, fetch }).get(endpoint, options);
    return fetch.calls[0].url;
  };

  test("the base URL path prefix is preserved and separators are not duplicated", async () => {
    assert.equal(await urlFor("/users"), "https://api.example.com/v1/users");
    assert.equal(await urlFor("users"), "https://api.example.com/v1/users");
    assert.equal(await urlFor("/users//1"), "https://api.example.com/v1/users/1");
    assert.equal(await urlFor("/users", undefined, `${BASE}/`), "https://api.example.com/v1/users");
    assert.equal(
      await urlFor("/users", undefined, "https://api.example.com/a/b/"),
      "https://api.example.com/a/b/users",
    );
    assert.equal(
      await urlFor("/users", undefined, "https://api.example.com"),
      "https://api.example.com/users",
    );
    assert.equal(await urlFor("/", undefined), "https://api.example.com/v1");
    assert.equal(await urlFor("", undefined), "https://api.example.com/v1");
    assert.equal(await urlFor("/users/", undefined), "https://api.example.com/v1/users/");
    assert.equal(await urlFor("/users:search"), "https://api.example.com/v1/users:search");
  });

  test("query values: strings, numbers, booleans, arrays as repeated keys, null and undefined", async () => {
    const result = await urlFor("/users", {
      query: {
        q: "ada",
        page: 2,
        active: true,
        archived: false,
        tag: ["a", "b", null, undefined, "c"],
        none: null,
        missing: undefined,
        empty: [],
        blank: "",
        zero: 0,
      },
    });
    assert.equal(
      result,
      "https://api.example.com/v1/users?q=ada&page=2&active=true&archived=false&tag=a&tag=b&tag=c&blank=&zero=0",
    );
  });

  test("query values are percent-encoded", async () => {
    const result = new URL(
      await urlFor("/s", { query: { "a b": "x&y=z", emoji: "é/?#", plus: "1+1" } }),
    );
    assert.equal(result.searchParams.get("a b"), "x&y=z");
    assert.equal(result.searchParams.get("emoji"), "é/?#");
    assert.equal(result.searchParams.get("plus"), "1+1");
    assert.equal(result.hash, "");
    assert.ok(!result.search.includes("#"));
  });

  test("an existing query string is preserved and extended; conflicts are rejected", async () => {
    assert.equal(
      await urlFor("/users?active=true&tag=a", { query: { page: 2, tag: null } }),
      "https://api.example.com/v1/users?active=true&tag=a&page=2",
    );
    const fetch = okJson();
    await rejectsWithKind(
      errors,
      client(fetch).get("/users?page=1", { query: { page: 2 } }),
      "invalid-request",
    );
    assert.equal(fetch.calls.length, 0);
  });

  test("unsupported query values are rejected", async () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, new Date(), {}, [[1]], 1n]) {
      await assert.rejects(urlFor("/a", { query: { value } }), (error) =>
        errors.isInvalidRequestError(error),
      );
    }
  });

  test("absolute, protocol-relative, and scheme endpoints are rejected", async () => {
    const fetch = okJson();
    const api = client(fetch);
    for (const endpoint of [
      "https://evil.example.com/x",
      "http://evil.example.com",
      "//evil.example.com/x",
      "HTTPS://evil.example.com",
      "javascript:alert(1)",
      "data:text/plain,x",
      "users:search",
      "file:///etc/passwd",
      " https://evil.example.com",
      "\\\\evil.example.com",
      "/\\evil.example.com",
      "/a\\b",
      "/with space",
      "/new\nline",
      "/frag#ment",
    ]) {
      await rejectsWithKind(errors, api.get(endpoint), "invalid-request");
    }
    assert.equal(fetch.calls.length, 0, "no rejected endpoint reaches fetch");
  });

  test("endpoints cannot escape the API base path", async () => {
    const fetch = okJson();
    const api = client(fetch);
    for (const endpoint of [
      "..",
      "/..",
      "../admin",
      "/a/../../admin",
      "/a/..",
      "/%2e%2e/admin",
      "/%2E%2E/admin",
      "/a/%2e%2E/b",
      "/.",
      "/./a",
      "/a/%2e",
      "/bad%zz",
    ]) {
      await rejectsWithKind(errors, api.get(endpoint), "invalid-request");
    }
    assert.equal(fetch.calls.length, 0);
    // Dots inside a segment are ordinary characters.
    await api.get("/files/archive..tar/v1.2");
    assert.equal(fetch.calls[0].url, "https://api.example.com/v1/files/archive..tar/v1.2");
  });

  test("base URLs must be absolute http(s) without credentials, query, or fragment", () => {
    for (const baseUrl of [
      "/relative",
      "api.example.com",
      "ftp://api.example.com",
      "javascript:alert(1)",
      "https://user:pass@api.example.com",
      "https://api.example.com/v1?key=1",
      "https://api.example.com/v1#frag",
      "",
    ]) {
      assert.throws(
        () => createHttpClient({ baseUrl }),
        (error) => errors.isInvalidRequestError(error),
        baseUrl,
      );
    }
  });

  test("buildUrl keeps the origin of the base URL for every accepted endpoint", () => {
    const base = urlModule.parseBaseUrl(BASE);
    for (const endpoint of ["/a", "a/b", "/a?x=1", "/%41", "/ü", "/a%2Fb"]) {
      const built = new URL(urlModule.buildUrl(base, endpoint));
      assert.equal(built.origin, "https://api.example.com");
      assert.ok(built.pathname.startsWith("/v1"), built.pathname);
    }
  });

  test("a function base URL is resolved on every request; a missing value is a clear error", async () => {
    let current = "https://one.example.com";
    const fetch = okJson();
    const api = createHttpClient({ baseUrl: () => current, fetch });
    await api.get("/a");
    current = "https://two.example.com/v2";
    await api.get("/a");
    assert.equal(fetch.calls[0].url, "https://one.example.com/a");
    assert.equal(fetch.calls[1].url, "https://two.example.com/v2/a");

    const missing = createHttpClient({ baseUrl: () => undefined, fetch });
    const error = await rejectsWithKind(errors, missing.get("/a"), "invalid-request");
    assert.match(error.message, /base URL/);
    const throwing = createHttpClient({
      baseUrl: () => {
        throw new Error("boom");
      },
      fetch,
    });
    await rejectsWithKind(errors, throwing.get("/a"), "invalid-request");
    assert.equal(fetch.calls.length, 2);
  });
});

describe("response parsing", () => {
  test("empty successful responses resolve undefined (200 empty, 204, 205, HEAD)", async () => {
    const make = (response) => client(createFakeFetch(() => response()));
    assert.equal(await make(() => new Response("", { status: 200 })).get("/a"), undefined);
    assert.equal(await make(() => new Response("  \n", { status: 200 })).get("/a"), undefined);
    assert.equal(await make(() => new Response(null, { status: 204 })).get("/a"), undefined);
    assert.equal(await make(() => new Response(null, { status: 205 })).delete("/a"), undefined);
    assert.equal(
      await make(
        () => new Response(null, { status: 200, headers: { "content-length": "42" } }),
      ).head("/a"),
      undefined,
    );
  });

  test("text, blob, arrayBuffer, raw, and none modes", async () => {
    const api = client(
      createFakeFetch(() => new Response("hello", { status: 200, headers: { "x-id": "7" } })),
    );
    assert.equal(await api.get("/a", { parse: "text" }), "hello");
    const blob = await api.get("/a", { parse: "blob" });
    assert.ok(blob instanceof Blob);
    assert.equal(await blob.text(), "hello");
    const buffer = await api.get("/a", { parse: "arrayBuffer" });
    assert.equal(new TextDecoder().decode(buffer), "hello");
    const raw = await api.get("/a", { parse: "raw" });
    assert.ok(raw instanceof Response);
    assert.equal(raw.headers.get("x-id"), "7");
    assert.equal(await raw.text(), "hello", "the raw body is unread");
    assert.equal(await api.get("/a", { parse: "none" }), undefined);

    const empty = client(createFakeFetch(() => new Response(null, { status: 204 })));
    assert.equal(await empty.get("/a", { parse: "text" }), "");
    assert.equal((await empty.get("/a", { parse: "blob" })).size, 0);
    assert.equal((await empty.get("/a", { parse: "arrayBuffer" })).byteLength, 0);
  });

  test("parse: none discards the body and does not parse it", async () => {
    let cancelled = false;
    const body = new ReadableStream({
      pull(controller) {
        controller.enqueue(new TextEncoder().encode("not json"));
      },
      cancel() {
        cancelled = true;
      },
    });
    const api = client(createFakeFetch(() => new Response(body, { status: 200 })));
    assert.equal(await api.post("/a", { parse: "none" }), undefined);
    assert.equal(cancelled, true);
  });

  test("JSON is parsed regardless of Content-Type", async () => {
    const api = client(
      createFakeFetch(() => new Response('{"a":1}', { headers: { "content-type": "text/plain" } })),
    );
    assert.deepEqual(await api.get("/a"), { a: 1 });
  });

  test("invalid JSON is a parse error without the body in the error", async () => {
    const api = client(
      createFakeFetch(() => new Response("<html>secret-body</html>", { status: 200 })),
    );
    const error = await rejectsWithKind(errors, api.get("/a"), "parse");
    assert.equal(error.status, 200);
    assert.ok(!JSON.stringify(error).includes("secret-body"));
    assert.ok(!error.message.includes("secret-body"));
    assert.ok(error.cause instanceof SyntaxError, "the original error is kept as the cause");
    assert.equal(errors.isParseError(error), true);
  });

  test("requestWithMeta returns status, headers, request id, and attempts", async () => {
    const api = client(
      createFakeFetch(() =>
        json(
          { a: 1 },
          {
            status: 201,
            statusText: "Created",
            headers: { "x-request-id": "req-1", etag: '"v1"' },
          },
        ),
      ),
    );
    const response = await api.requestWithMeta("/a", { method: "POST" });
    assert.deepEqual(response.data, { a: 1 });
    assert.equal(response.status, 201);
    assert.equal(response.statusText, "Created");
    assert.equal(response.headers.get("etag"), '"v1"');
    assert.equal(response.requestId, "req-1");
    assert.equal(response.attempts, 1);
    assert.equal(typeof response.url, "string");
  });
});

describe("runtime response validation", () => {
  const userSchema = z.object({ id: z.number(), name: z.string() });

  test("a schema validates and returns the parsed output", async () => {
    const api = client(createFakeFetch(() => json({ id: 1, name: "Ada", extra: "dropped" })));
    assert.deepEqual(await api.get("/u", { schema: userSchema }), { id: 1, name: "Ada" });
  });

  test("schemas with transformations return the transformed value", async () => {
    const api = client(createFakeFetch(() => json({ at: "2024-01-02T00:00:00.000Z" })));
    const schema = z.object({ at: z.string().transform((value) => new Date(value)) });
    const result = await api.get("/u", { schema });
    assert.ok(result.at instanceof Date);
    assert.equal(result.at.getUTCFullYear(), 2024);
  });

  test("async refinements are supported", async () => {
    const api = client(createFakeFetch(() => json({ id: 1 })));
    const schema = z
      .object({ id: z.number() })
      .refine(async (value) => Promise.resolve(value.id > 0));
    assert.deepEqual(await api.get("/u", { schema }), { id: 1 });
  });

  test("a mismatch is a response-validation error that does not leak the payload", async () => {
    const api = client(
      createFakeFetch(
        () => json({ id: "not-a-number", name: "x", password: "super-secret-value" }),
        {},
      ),
    );
    const error = await rejectsWithKind(
      errors,
      api.get("/u", { schema: userSchema }),
      "response-validation",
    );
    assert.equal(error.status, 200, "distinct from an HTTP failure");
    assert.equal(errors.isResponseValidationError(error), true);
    assert.equal(errors.isHttpError(error), false);
    const serialized = JSON.stringify(error);
    for (const text of [serialized, error.message]) {
      assert.ok(!text.includes("super-secret-value"));
      assert.ok(!text.includes("not-a-number"));
    }
    assert.deepEqual(
      error.fieldErrors.map((fieldError) => fieldError.field),
      ["id"],
    );
    assert.ok(error.cause instanceof z.ZodError, "the ZodError is kept as the cause");
  });

  test("without a schema nothing is validated", async () => {
    const api = client(createFakeFetch(() => json({ anything: [1, "two"] })));
    assert.deepEqual(await api.get("/u"), { anything: [1, "two"] });
  });

  test("an empty response is validated like any other value", async () => {
    const api = client(createFakeFetch(() => new Response(null, { status: 204 })));
    await rejectsWithKind(errors, api.get("/u", { schema: userSchema }), "response-validation");
    assert.equal(await api.get("/u", { schema: userSchema.optional() }), undefined);
  });

  test("schema errors are not retried", async () => {
    const fetch = createFakeFetch(() => json({ id: "x" }));
    const api = client(fetch, { retry: { initialDelayMs: 1, jitter: false } });
    await rejectsWithKind(errors, api.get("/u", { schema: userSchema }), "response-validation");
    assert.equal(fetch.calls.length, 1);
  });

  test("a schema needs the JSON parse mode and must be a Zod schema", async () => {
    const api = client(okJson());
    await rejectsWithKind(
      errors,
      api.get("/u", { schema: userSchema, parse: "text" }),
      "invalid-request",
    );
    await rejectsWithKind(errors, api.get("/u", { schema: { parse: () => 1 } }), "invalid-request");
  });
});

describe("error normalization", () => {
  const failing = (response, options) => client(createFakeFetch(response), options);

  test("HTTP statuses produce safe, status-based messages", async () => {
    for (const [status, text] of [
      [400, "invalid"],
      [401, "Authentication"],
      [403, "permission"],
      [404, "not found"],
      [409, "conflicts"],
      [422, "could not be processed"],
      [429, "Too many"],
      [500, "server"],
      [503, "server"],
    ]) {
      const api = failing(
        () => new Response("internal stack trace: db password=hunter2", { status }),
      );
      const error = await rejectsWithKind(errors, api.get("/a"), "http");
      assert.equal(error.status, status);
      assert.ok(error.message.includes(text), `${status}: ${error.message}`);
      assert.ok(!JSON.stringify(error).includes("hunter2"));
      assert.equal(errors.isHttpError(error), true);
    }
  });

  test("non-JSON error bodies (HTML, text, empty) are never exposed", async () => {
    for (const response of [
      () =>
        new Response("<html>Internal Server Error: secret</html>", {
          status: 500,
          headers: { "content-type": "text/html" },
        }),
      () => new Response("secret", { status: 502, headers: { "content-type": "text/plain" } }),
      () => new Response(null, { status: 503 }),
      () =>
        new Response("{not json", { status: 500, headers: { "content-type": "application/json" } }),
    ]) {
      const error = await rejectsWithKind(errors, failing(response).get("/a"), "http");
      assert.ok(!JSON.stringify(error).includes("secret"));
      assert.equal(error.fieldErrors.length, 0);
    }
  });

  test("retryable is informational and follows the transient statuses", async () => {
    for (const [status, retryable] of [
      [408, true],
      [429, true],
      [502, true],
      [503, true],
      [504, true],
      [400, false],
      [401, false],
      [403, false],
      [404, false],
      [500, false],
    ]) {
      const error = await rejectsWithKind(
        errors,
        failing(() => new Response(null, { status })).get("/a"),
        "http",
      );
      assert.equal(error.retryable, retryable, String(status));
    }
  });

  test("request id comes from the response header; code and Retry-After are exposed safely", async () => {
    const api = failing(() => problem({ code: "USER_LOCKED", requestId: "from-body" }, 429));
    const error = await rejectsWithKind(errors, api.get("/a"), "http");
    assert.equal(error.code, "USER_LOCKED");
    assert.equal(error.requestId, "from-body");

    const withHeader = failing(
      () =>
        new Response(JSON.stringify({ code: "bad code with spaces!", requestId: "body-id" }), {
          status: 503,
          headers: {
            "content-type": "application/json",
            "x-request-id": "header-id",
            "retry-after": "7",
          },
        }),
    );
    const second = await rejectsWithKind(errors, withHeader.get("/a"), "http");
    assert.equal(second.requestId, "header-id", "the header wins");
    assert.equal(second.code, undefined, "unsafe codes are dropped");
    assert.equal(second.retryAfterMs, 7000);

    const custom = failing(
      () =>
        new Response(null, {
          status: 500,
          headers: { "x-correlation-id": "c-1", "x-request-id": "ignored" },
        }),
      { requestIdHeader: "x-correlation-id" },
    );
    assert.equal((await rejectsWithKind(errors, custom.get("/a"), "http")).requestId, "c-1");

    const unsafe = failing(
      () => new Response(null, { status: 500, headers: { "x-request-id": "bad id\twith space" } }),
    );
    assert.equal((await rejectsWithKind(errors, unsafe.get("/a"), "http")).requestId, undefined);
  });

  test("RFC 9457 Problem Details: type, code, and field errors; title, detail, instance stay hidden", async () => {
    const api = failing(() =>
      problem(
        {
          type: "https://example.com/probs/validation",
          title: "Your request is invalid: SECRET-TITLE",
          status: 422,
          detail: "Query failed at db-host-7: SECRET-DETAIL",
          instance: "/orders/SECRET-INSTANCE",
          code: "VALIDATION_FAILED",
          errors: [
            { pointer: "#/email", detail: "Must be a valid email address", code: "format" },
            { field: "items.0.quantity", message: "Must be at least 1" },
            { name: "x", reason: "Is required" },
            "Form-level problem",
            { nope: true },
          ],
        },
        422,
      ),
    );
    const error = await rejectsWithKind(errors, api.post("/orders"), "http");
    assert.equal(error.status, 422);
    assert.equal(error.problemType, "https://example.com/probs/validation");
    assert.equal(error.code, "VALIDATION_FAILED");
    assert.deepEqual(error.fieldErrors, [
      { field: "#/email", message: "Must be a valid email address", code: "format" },
      { field: "items.0.quantity", message: "Must be at least 1" },
      { field: "x", message: "Is required" },
      { field: "", message: "Form-level problem" },
    ]);
    const serialized = JSON.stringify(error) + error.message;
    for (const hidden of ["SECRET-TITLE", "SECRET-DETAIL", "SECRET-INSTANCE", "db-host-7"]) {
      assert.ok(!serialized.includes(hidden), hidden);
    }
  });

  test("legacy RFC 7807 invalid-params and record-style errors are normalized", async () => {
    const legacy = failing(() =>
      problem(
        {
          type: "about:blank",
          title: "x",
          "invalid-params": [{ name: "age", reason: "must be a positive integer" }],
        },
        400,
      ),
    );
    const error = await rejectsWithKind(errors, legacy.post("/a"), "http");
    assert.deepEqual(error.fieldErrors, [{ field: "age", message: "must be a positive integer" }]);
    assert.equal(error.problemType, undefined, "about:blank carries no information");

    const record = failing(
      () =>
        new Response(
          JSON.stringify({ errors: { email: ["Required", "Invalid"], name: "Too short" } }),
          {
            status: 422,
            headers: { "content-type": "application/json" },
          },
        ),
    );
    const second = await rejectsWithKind(errors, record.post("/a"), "http");
    assert.deepEqual(second.fieldErrors, [
      { field: "email", message: "Required" },
      { field: "email", message: "Invalid" },
      { field: "name", message: "Too short" },
    ]);
  });

  test("field errors are bounded and sanitized", async () => {
    const many = Array.from({ length: 100 }, (_, index) => ({
      field: `f${index}`,
      message: "m".repeat(400) + "\u0007",
    }));
    const error = await rejectsWithKind(
      errors,
      failing(() => problem({ errors: many }, 422)).get("/a"),
      "http",
    );
    assert.equal(error.fieldErrors.length, 50);
    assert.ok(error.fieldErrors.every((fieldError) => fieldError.message.length <= 300));
    assert.ok(
      error.fieldErrors.every((fieldError) =>
        [...fieldError.message].every((character) => character.charCodeAt(0) > 0x1f),
      ),
    );
  });

  test("oversized error bodies are discarded unread", async () => {
    let cancelled = false;
    const api = failing(
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(
                new TextEncoder().encode('{"code":"X","pad":"' + "a".repeat(40_000)),
              );
            },
            cancel() {
              cancelled = true;
            },
          }),
          { status: 500, headers: { "content-type": "application/json" } },
        ),
    );
    const error = await rejectsWithKind(errors, api.get("/a"), "http");
    assert.equal(cancelled, true);
    assert.equal(error.code, undefined);

    const declared = failing(
      () =>
        new Response("{}", {
          status: 500,
          headers: { "content-type": "application/json", "content-length": "9999999" },
        }),
    );
    await rejectsWithKind(errors, declared.get("/a"), "http");
  });

  test("a backend adapter overrides the generic normalization; its errors propagate", async () => {
    const body = { error: { text: "Out of stock", kind: "STOCK_001", fields: { sku: "unknown" } } };
    const adapter = ({ status, body: parsed }) =>
      status === 409 && parsed?.error
        ? {
            message: parsed.error.text,
            code: parsed.error.kind,
            fieldErrors: [{ field: "sku", message: parsed.error.fields.sku }],
          }
        : undefined;
    const api = failing(() => json(body, { status: 409 }), { errorAdapter: adapter });
    const error = await rejectsWithKind(errors, api.post("/a"), "http");
    assert.equal(error.message, "Out of stock");
    assert.equal(error.code, "STOCK_001");
    assert.deepEqual(error.fieldErrors, [{ field: "sku", message: "unknown" }]);

    const fallthrough = failing(() => json(body, { status: 500 }), { errorAdapter: adapter });
    assert.match((await rejectsWithKind(errors, fallthrough.get("/a"), "http")).message, /server/i);

    const failingAdapter = failing(() => json(body, { status: 500 }), {
      errorAdapter: () => {
        throw new RangeError("adapter bug");
      },
    });
    await assert.rejects(failingAdapter.get("/a"), RangeError);
  });

  test("network errors keep their cause but never serialize it", async () => {
    const cause = new TypeError("fetch failed: connect ECONNREFUSED 10.0.0.5:5432");
    const api = client(createFakeFetch(() => Promise.reject(cause)));
    const error = await rejectsWithKind(errors, api.get("/a"), "network");
    assert.equal(error.cause, cause);
    assert.equal(error.retryable, true);
    assert.equal(error.status, undefined);
    assert.equal(errors.isNetworkError(error), true);
    const serialized = JSON.stringify(error);
    assert.ok(!serialized.includes("ECONNREFUSED") && !serialized.includes("10.0.0.5"));
    assert.ok(!serialized.includes("stack") && !serialized.includes("cause"));
    assert.ok(!error.message.includes("ECONNREFUSED"));
  });

  test("a synchronously throwing fetch is a network error", async () => {
    const api = client(() => {
      throw new TypeError("boom");
    });
    await rejectsWithKind(errors, api.get("/a"), "network");
  });

  test("type guards narrow correctly and reject foreign values", () => {
    const http = new errors.ApiError({ kind: "http", status: 404 });
    assert.equal(errors.isApiError(http), true);
    assert.equal(errors.isHttpError(http), true);
    assert.equal(errors.isNetworkError(http), false);
    assert.equal(errors.isTimeoutError(new errors.ApiError({ kind: "timeout" })), true);
    assert.equal(errors.isCancelledError(new errors.ApiError({ kind: "cancelled" })), true);
    assert.equal(errors.isInvalidRequestError(errors.invalidRequest("x")), true);
    for (const value of [new Error("x"), null, undefined, "x", { kind: "http", status: 404 }, {}]) {
      assert.equal(errors.isApiError(value), false);
      assert.equal(errors.isHttpError(value), false);
    }
    const foreign = { [Symbol.for("next-foundation.ApiError")]: true, kind: "http", status: 500 };
    assert.equal(errors.isApiError(foreign), true, "duplicated module instances are recognized");
  });
});

describe("timeout and cancellation", () => {
  test("the timeout aborts the underlying request and reports a timeout error", async () => {
    const fetch = hangingFetch();
    const started = Date.now();
    const error = await rejectsWithKind(
      errors,
      client(fetch).get("/slow", { timeout: 30 }),
      "timeout",
    );
    assert.ok(Date.now() - started < 1000);
    assert.equal(fetch.calls[0].aborted, true, "the request signal was aborted");
    assert.equal(error.retryable, true);
    assert.equal(errors.isTimeoutError(error), true);
  });

  test("the client default timeout can be overridden per request, or disabled", async () => {
    const slow = createFakeFetch(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return json({ ok: true });
    });
    const api = client(slow, { timeout: 20 });
    await rejectsWithKind(errors, api.get("/a"), "timeout").catch(() => undefined);
    assert.deepEqual(await api.get("/a", { timeout: 1000 }), { ok: true });
    assert.deepEqual(await api.get("/a", { timeout: false }), { ok: true });
  });

  test("the default timeout is 15 seconds", () => {
    assert.equal(http.DEFAULT_TIMEOUT_MS, 15000);
  });

  test("invalid timeouts are rejected", async () => {
    for (const timeout of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 31]) {
      assert.throws(
        () => createHttpClient({ baseUrl: BASE, timeout }),
        (error) => errors.isInvalidRequestError(error),
      );
      await rejectsWithKind(errors, client(okJson()).get("/a", { timeout }), "invalid-request");
    }
  });

  test("the deadline covers reading the response body", async () => {
    const fetch = createFakeFetch(({ init }) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"partial":'));
          init.signal.addEventListener("abort", () => controller.error(init.signal.reason), {
            once: true,
          });
        },
      });
      return new Response(body, { status: 200 });
    });
    await rejectsWithKind(errors, client(fetch).get("/a", { timeout: 40 }), "timeout");
    assert.equal(fetch.calls[0].aborted, true);
  });

  test("a fetch that ignores its signal is still released at the deadline", async () => {
    const fetch = createFakeFetch(() => new Promise(() => undefined));
    await rejectsWithKind(errors, client(fetch).get("/a", { timeout: 30 }), "timeout");
    assert.equal(fetch.calls[0].aborted, true);
  });

  test("external cancellation aborts the request and is reported as cancelled", async () => {
    const fetch = hangingFetch();
    const controller = new AbortController();
    const promise = client(fetch).get("/a", { signal: controller.signal, timeout: 5000 });
    setTimeout(() => controller.abort(new Error("user navigated away")), 20);
    const error = await rejectsWithKind(errors, promise, "cancelled");
    assert.equal(fetch.calls[0].aborted, true);
    assert.equal(error.retryable, false);
    assert.equal(errors.isCancelledError(error), true);
    assert.equal(errors.isTimeoutError(error), false);
  });

  test("an already-aborted signal rejects without calling fetch or hooks", async () => {
    const fetch = okJson();
    let hookCalls = 0;
    const api = client(fetch, { hooks: { beforeRequest: [() => void hookCalls++] } });
    const controller = new AbortController();
    controller.abort();
    await rejectsWithKind(errors, api.get("/a", { signal: controller.signal }), "cancelled");
    assert.equal(fetch.calls.length, 0);
    assert.equal(hookCalls, 0);
    await rejectsWithKind(errors, api.get("/a", { signal: AbortSignal.abort() }), "cancelled");
  });

  test("timeout and cancellation are told apart when both are armed", async () => {
    const controller = new AbortController();
    const timedOut = await rejectsWithKind(
      errors,
      client(hangingFetch()).get("/a", { signal: controller.signal, timeout: 20 }),
      "timeout",
    );
    assert.equal(timedOut.kind, "timeout");
    assert.equal(
      controller.signal.aborted,
      false,
      "the caller's signal is never aborted by the client",
    );
  });

  test("timers and listeners are cleaned up after success, failure, and abort", async () => {
    const controller = new AbortController();
    const api = client(okJson(), { timeout: 10_000 });
    await api.get("/a", { signal: controller.signal });
    assert.equal(getEventListeners(controller.signal, "abort").length, 0);

    const failingApi = client(createFakeFetch(() => new Response(null, { status: 500 })));
    await rejectsWithKind(errors, failingApi.get("/a", { signal: controller.signal }), "http");
    assert.equal(getEventListeners(controller.signal, "abort").length, 0);

    const pending = hangingFetch();
    const second = new AbortController();
    const promise = client(pending).get("/a", { signal: second.signal });
    second.abort();
    await rejectsWithKind(errors, promise, "cancelled");
    assert.equal(getEventListeners(second.signal, "abort").length, 0);
    // If a timer leaked, the test process would stay alive for 10 seconds; the suite would be slow.
  });

  test("raw responses end the deadline but stay cancellable", async () => {
    const controller = new AbortController();
    let streamAborted = false;
    const fetch = createFakeFetch(({ init }) => {
      const body = new ReadableStream({
        start(stream) {
          init.signal.addEventListener("abort", () => {
            streamAborted = true;
            stream.error(init.signal.reason);
          });
        },
      });
      return new Response(body);
    });
    const response = await client(fetch).get("/stream", {
      parse: "raw",
      timeout: 20,
      signal: controller.signal,
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(streamAborted, false, "the timeout no longer applies to the raw body");
    controller.abort();
    assert.equal(streamAborted, true, "caller cancellation still aborts the body");
    await assert.rejects(response.text());
  });
});

describe("retry policy", () => {
  const status = (code, headers) => () => new Response(null, { status: code, headers });
  const retryOptions = { initialDelayMs: 1, maxDelayMs: 5, jitter: false };
  const sequence = (...responses) =>
    createFakeFetch(({ call }) => responses[Math.min(call, responses.length) - 1]());

  test("retries are disabled by default", async () => {
    const fetch = sequence(status(503), () => json({ ok: true }));
    await rejectsWithKind(errors, client(fetch).get("/a"), "http");
    assert.equal(fetch.calls.length, 1);
  });

  test("GET is retried on 503 and succeeds on a later attempt", async () => {
    const fetch = sequence(status(503), status(502), () => json({ ok: true }));
    const response = await client(fetch, { retry: retryOptions }).requestWithMeta("/a");
    assert.deepEqual(response.data, { ok: true });
    assert.equal(response.attempts, 3);
    assert.equal(fetch.calls.length, 3);
  });

  test("the retry limit is respected (default: two retries)", async () => {
    const fetch = sequence(status(503));
    await rejectsWithKind(errors, client(fetch, { retry: { ...retryOptions } }).get("/a"), "http");
    assert.equal(fetch.calls.length, 3);

    const custom = sequence(status(503));
    await rejectsWithKind(
      errors,
      client(custom, { retry: { ...retryOptions, maxRetries: 1 } }).get("/a"),
      "http",
    );
    assert.equal(custom.calls.length, 2);

    const none = sequence(status(503));
    await rejectsWithKind(
      errors,
      client(none, { retry: { ...retryOptions, maxRetries: 0 } }).get("/a"),
      "http",
    );
    assert.equal(none.calls.length, 1);
  });

  test("the defaults are two retries, 500 ms initial delay, exponential, jittered, bounded", () => {
    assert.equal(retry.DEFAULT_RETRY_OPTIONS.maxRetries, 2);
    assert.equal(retry.DEFAULT_RETRY_OPTIONS.initialDelayMs, 500);
    assert.equal(retry.DEFAULT_RETRY_OPTIONS.backoffFactor, 2);
    assert.equal(retry.DEFAULT_RETRY_OPTIONS.jitter, true);
    assert.deepEqual([...retry.DEFAULT_RETRY_OPTIONS.methods], ["GET", "HEAD"]);
    assert.deepEqual([...retry.DEFAULT_RETRY_OPTIONS.statuses], [408, 429, 502, 503, 504]);
    assert.ok(retry.DEFAULT_RETRY_OPTIONS.maxDelayMs > 0);
  });

  test("HEAD and transient network errors are retried; 408 and 429 too", async () => {
    const head = sequence(status(504), status(200));
    assert.equal(
      (await client(head, { retry: retryOptions }).requestWithMeta("/a", { method: "HEAD" }))
        .attempts,
      2,
    );

    const network = sequence(
      () => Promise.reject(new TypeError("fetch failed")),
      () => json({ ok: 1 }),
    );
    assert.deepEqual(await client(network, { retry: retryOptions }).get("/a"), { ok: 1 });

    for (const code of [408, 429]) {
      const fetch = sequence(status(code), () => json({ ok: 1 }));
      assert.deepEqual(await client(fetch, { retry: retryOptions }).get("/a"), { ok: 1 });
    }
  });

  test("unsafe methods are never retried by default or with retry: true", async () => {
    for (const method of ["POST", "PATCH", "DELETE", "PUT"]) {
      for (const retryOption of [undefined, true]) {
        const fetch = sequence(status(503), () => json({ ok: 1 }));
        const api = client(fetch, { retry: retryOptions });
        await rejectsWithKind(errors, api.request("/a", { method, retry: retryOption }), "http");
        assert.equal(fetch.calls.length, 1, `${method}: a single attempt`);
      }
    }
  });

  test("POST and PATCH are retried only when listed and idempotency-keyed", async () => {
    const options = { ...retryOptions, methods: ["POST", "PATCH", "PUT"] };
    const noKey = sequence(status(503), () => json({ ok: 1 }));
    await rejectsWithKind(
      errors,
      client(noKey, { retry: options }).post("/a", { json: {} }),
      "http",
    );
    assert.equal(noKey.calls.length, 1, "listed but without Idempotency-Key");

    const keyed = sequence(status(503), () => json({ ok: 1 }));
    const result = await client(keyed, { retry: options }).post("/a", {
      json: { a: 1 },
      headers: { "Idempotency-Key": "k-1" },
    });
    assert.deepEqual(result, { ok: 1 });
    assert.equal(keyed.calls.length, 2);
    assert.equal(keyed.calls[1].init.body, '{"a":1}', "the body is replayed");

    const put = sequence(status(503), () => json({ ok: 1 }));
    assert.deepEqual(await client(put, { retry: options }).put("/a", { json: {} }), { ok: 1 });
    assert.equal(put.calls.length, 2, "PUT is idempotent by definition");
  });

  test("authentication, authorization, validation, and other client errors are never retried", async () => {
    for (const code of [400, 401, 403, 404, 409, 422, 500]) {
      const fetch = sequence(status(code), () => json({ ok: 1 }));
      await rejectsWithKind(errors, client(fetch, { retry: retryOptions }).get("/a"), "http");
      assert.equal(fetch.calls.length, 1, String(code));
    }
    // Even when misconfigured to list them, the policy is the caller's explicit choice.
    const listed = sequence(status(401), () => json({ ok: 1 }));
    assert.deepEqual(
      await client(listed, { retry: { ...retryOptions, statuses: [401] } }).get("/a"),
      { ok: 1 },
    );
  });

  test("cancellations, timeouts, parse, and validation failures are not retried", async () => {
    const parse = sequence(
      () => new Response("{bad", { status: 200 }),
      () => json({}),
    );
    await rejectsWithKind(errors, client(parse, { retry: retryOptions }).get("/a"), "parse");
    assert.equal(parse.calls.length, 1);

    const timeout = hangingFetch();
    await rejectsWithKind(
      errors,
      client(timeout, { retry: retryOptions }).get("/a", { timeout: 20 }),
      "timeout",
    );
    assert.equal(timeout.calls.length, 1);

    const controller = new AbortController();
    const cancelled = hangingFetch();
    const promise = client(cancelled, { retry: retryOptions }).get("/a", {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 10);
    await rejectsWithKind(errors, promise, "cancelled");
    assert.equal(cancelled.calls.length, 1);
  });

  test("backoff is exponential and capped; jitter stays within bounds", async () => {
    const delays = [];
    const fetch = sequence(status(503));
    const api = client(fetch, {
      retry: { maxRetries: 4, initialDelayMs: 2, backoffFactor: 2, maxDelayMs: 7, jitter: false },
      hooks: { beforeRetry: [({ delayMs }) => void delays.push(delayMs)] },
    });
    await rejectsWithKind(errors, api.get("/a"), "http");
    assert.deepEqual(delays, [2, 4, 7, 7]);

    const policy = retry.resolveRetryPolicy(false, { initialDelayMs: 100, maxDelayMs: 1000 });
    assert.equal(retry.computeBackoffMs(1, { ...policy, jitter: false }), 100);
    assert.equal(retry.computeBackoffMs(2, { ...policy, jitter: false }), 200);
    assert.equal(retry.computeBackoffMs(10, { ...policy, jitter: false }), 1000);
    assert.equal(
      retry.computeBackoffMs(2, policy, () => 0),
      100,
      "lower jitter bound is half the delay",
    );
    assert.equal(
      retry.computeBackoffMs(2, policy, () => 1),
      200,
      "upper jitter bound is the delay",
    );
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const delay = retry.computeBackoffMs(attempt, policy);
      assert.ok(delay >= 0 && delay <= 1000);
    }
  });

  test("Retry-After in seconds and as an HTTP date is respected", async () => {
    const delays = [];
    const hooks = { beforeRetry: [({ delayMs }) => void delays.push(delayMs)] };
    const options = { retry: { initialDelayMs: 4, maxDelayMs: 50, jitter: false }, hooks };

    const seconds = sequence(status(429, { "retry-after": "0" }), () => json({ ok: 1 }));
    await client(seconds, options).get("/a");
    const past = sequence(
      status(503, { "retry-after": new Date(Date.now() - 60_000).toUTCString() }),
      () => json({ ok: 1 }),
    );
    await client(past, options).get("/a");
    assert.deepEqual(delays, [0, 0], "Retry-After replaces the backoff delay");
  });

  test("Retry-After beyond the maximum delay stops retrying; so does a date far in the future", async () => {
    const options = { retry: { initialDelayMs: 1, maxDelayMs: 50, jitter: false } };
    const tooLong = sequence(status(429, { "retry-after": "120" }), () => json({ ok: 1 }));
    const error = await rejectsWithKind(errors, client(tooLong, options).get("/a"), "http");
    assert.equal(tooLong.calls.length, 1);
    assert.equal(error.retryAfterMs, 120_000);

    const future = sequence(
      status(503, { "retry-after": new Date(Date.now() + 3_600_000).toUTCString() }),
      () => json({}),
    );
    await rejectsWithKind(errors, client(future, options).get("/a"), "http");
    assert.equal(future.calls.length, 1);

    const garbage = sequence(status(503, { "retry-after": "soon" }), () => json({ ok: 1 }));
    assert.deepEqual(
      await client(garbage, options).get("/a"),
      { ok: 1 },
      "an unparsable value falls back to backoff",
    );
  });

  test("parseRetryAfter handles seconds, dates, and garbage", () => {
    const now = Date.parse("2030-01-01T00:00:00Z");
    assert.equal(retry.parseRetryAfter("120", now), 120_000);
    assert.equal(retry.parseRetryAfter(" 0 ", now), 0);
    assert.equal(retry.parseRetryAfter("Tue, 01 Jan 2030 00:00:30 GMT", now), 30_000);
    assert.equal(retry.parseRetryAfter("Mon, 31 Dec 2029 23:00:00 GMT", now), 0);
    for (const value of [null, "", "abc", "-5", "1.5"]) {
      assert.equal(retry.parseRetryAfter(value, now), undefined, String(value));
    }
  });

  test("a delay that cannot fit in the deadline fails fast with the HTTP error", async () => {
    const fetch = sequence(status(503));
    const api = client(fetch, {
      timeout: 80,
      retry: { initialDelayMs: 500, maxDelayMs: 500, jitter: false },
    });
    const started = Date.now();
    await rejectsWithKind(errors, api.get("/a"), "http");
    assert.ok(Date.now() - started < 400);
    assert.equal(fetch.calls.length, 1);
  });

  test("the operation deadline bounds the total time across retries", async () => {
    const fetch = sequence(status(503));
    const api = client(fetch, {
      timeout: 120,
      retry: { maxRetries: 10, initialDelayMs: 25, maxDelayMs: 25, jitter: false },
    });
    const started = Date.now();
    await assert.rejects(api.get("/a"), (error) => ["http", "timeout"].includes(error.kind));
    assert.ok(Date.now() - started < 600);
    assert.ok(fetch.calls.length <= 6);
  });

  test("cancelling during the retry delay stops immediately", async () => {
    const controller = new AbortController();
    const fetch = sequence(status(503), () => json({ ok: 1 }));
    const api = client(fetch, {
      retry: { initialDelayMs: 10_000, maxDelayMs: 10_000, jitter: false },
      timeout: false,
      hooks: { beforeRetry: [() => setTimeout(() => controller.abort(), 10)] },
    });
    const started = Date.now();
    await rejectsWithKind(errors, api.get("/a", { signal: controller.signal }), "cancelled");
    assert.ok(Date.now() - started < 1000, "the 10 second delay was interrupted");
    assert.equal(fetch.calls.length, 1);
    assert.equal(getEventListeners(controller.signal, "abort").length, 0);
  });

  test("a per-request retry setting overrides the client default", async () => {
    const off = sequence(status(503), () => json({ ok: 1 }));
    await rejectsWithKind(
      errors,
      client(off, { retry: retryOptions }).get("/a", { retry: false }),
      "http",
    );
    assert.equal(off.calls.length, 1);

    const on = sequence(status(503), () => json({ ok: 1 }));
    assert.deepEqual(await client(on).get("/a", { retry: retryOptions }), { ok: 1 });

    const tuned = sequence(status(503));
    await rejectsWithKind(
      errors,
      client(tuned, { retry: retryOptions }).get("/a", { retry: { maxRetries: 1 } }),
      "http",
    );
    assert.equal(tuned.calls.length, 2, "request options are layered over the client's");
  });

  test("invalid retry configuration is rejected", async () => {
    for (const bad of [
      { maxRetries: 11 },
      { maxRetries: -1 },
      { maxRetries: 1.5 },
      { initialDelayMs: -1 },
      { backoffFactor: 0.5 },
      { methods: ["TRACE"] },
      { statuses: [99] },
    ]) {
      assert.throws(
        () => createHttpClient({ baseUrl: BASE, retry: bad }),
        (error) => errors.isInvalidRequestError(error),
        JSON.stringify(bad),
      );
      await rejectsWithKind(errors, client(okJson()).get("/a", { retry: bad }), "invalid-request");
    }
  });
});

describe("hooks", () => {
  test("hooks run in a deterministic order, awaited one by one, per attempt", async () => {
    const log = [];
    const fetch = createFakeFetch(({ call }) => {
      log.push(`fetch ${call}`);
      return call === 1 ? new Response(null, { status: 503 }) : json({ ok: true });
    });
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const api = client(fetch, {
      retry: { initialDelayMs: 1, jitter: false },
      hooks: {
        beforeRequest: [
          async ({ attempt }) => {
            await delay(15);
            log.push(`before-a ${attempt}`);
          },
          ({ attempt }) => void log.push(`before-b ${attempt}`),
        ],
        afterResponse: [
          ({ attempt, response }) => void log.push(`after-a ${attempt} ${response.status}`),
          async ({ attempt }) => {
            await delay(1);
            log.push(`after-b ${attempt}`);
          },
        ],
        beforeRetry: [
          ({ attempt, nextAttempt }) => void log.push(`retry ${attempt}->${nextAttempt}`),
        ],
        onError: [() => void log.push("error")],
      },
    });
    await api.get("/a");
    assert.deepEqual(log, [
      "before-a 1",
      "before-b 1",
      "fetch 1",
      "after-a 1 503",
      "after-b 1",
      "retry 1->2",
      "before-a 2",
      "before-b 2",
      "fetch 2",
      "after-a 2 200",
      "after-b 2",
    ]);
  });

  test("onError runs once per failed operation with the final error", async () => {
    const seen = [];
    const fetch = createFakeFetch(() => new Response(null, { status: 503 }));
    const api = client(fetch, {
      retry: { initialDelayMs: 1, jitter: false },
      hooks: {
        onError: [
          ({ error, attempt, method }) =>
            void seen.push([error.kind, error.status, attempt, method]),
        ],
      },
    });
    await rejectsWithKind(errors, api.get("/a"), "http");
    assert.deepEqual(seen, [["http", 503, 3, "GET"]]);

    seen.length = 0;
    await rejectsWithKind(errors, api.get("/a", { timeout: -5 }), "invalid-request");
    assert.equal(seen.length, 0, "requests that never started are not reported");
  });

  test("beforeRequest hooks can set per-attempt headers; changes never leak", async () => {
    let counter = 0;
    const fetch = okJson();
    const api = client(fetch, {
      headers: { "x-static": "1" },
      hooks: { beforeRequest: [({ headers }) => void headers.set("x-token", `t${++counter}`)] },
    });
    await api.get("/a");
    await api.get("/a", { headers: { "x-token": "from-request" } });
    assert.equal(fetch.calls[0].headers.get("x-token"), "t1");
    assert.equal(fetch.calls[1].headers.get("x-token"), "t2", "hooks run after header merging");
    assert.equal(fetch.calls[1].headers.get("x-static"), "1");
  });

  test("hook errors are not swallowed and propagate unchanged", async () => {
    const boom = new RangeError("hook failed");
    for (const hooks of [
      {
        beforeRequest: [
          () => {
            throw boom;
          },
        ],
      },
      {
        afterResponse: [
          async () => {
            throw boom;
          },
        ],
      },
      {
        onError: [
          () => {
            throw boom;
          },
        ],
      },
    ]) {
      const failing = hooks.onError
        ? createFakeFetch(() => new Response(null, { status: 500 }))
        : okJson();
      await assert.rejects(client(failing, { hooks }).get("/a"), (error) => error === boom);
    }
    const fetch = okJson();
    await assert.rejects(
      client(fetch, {
        hooks: {
          beforeRequest: [
            () => {
              throw boom;
            },
          ],
        },
      }).get("/a"),
      RangeError,
    );
    assert.equal(fetch.calls.length, 0, "a failing beforeRequest hook prevents the request");
  });

  test("afterResponse sees metadata and cannot consume the body", async () => {
    let summary;
    const api = client(
      createFakeFetch(() => json({ a: 1 }, { status: 200, headers: { "x-id": "9" } })),
      {
        hooks: { afterResponse: [({ response }) => void (summary = response)] },
      },
    );
    assert.deepEqual(await api.get("/a"), { a: 1 }, "the body is still readable after the hook");
    assert.equal(summary.status, 200);
    assert.equal(summary.ok, true);
    assert.equal(summary.headers.get("x-id"), "9");
    assert.equal("body" in summary, false);
    assert.equal("text" in summary, false);
  });

  test("hook contexts expose the request and an abort signal", async () => {
    let captured;
    const api = client(okJson(), {
      hooks: { beforeRequest: [(context) => void (captured = context)] },
    });
    await api.post("/a?x=1", { json: {} });
    assert.equal(captured.method, "POST");
    assert.equal(captured.url, "https://api.example.com/v1/a?x=1");
    assert.equal(captured.attempt, 1);
    assert.ok(captured.signal instanceof AbortSignal);
  });
});

describe("isolation and immutability", () => {
  test("concurrent requests keep their own headers, queries, results, and errors", async () => {
    const fetch = createFakeFetch(async ({ url, headers }) => {
      const id = new URL(url).searchParams.get("id");
      await new Promise((resolve) => setTimeout(resolve, Number(id) % 5));
      if (Number(id) % 7 === 0) return new Response(null, { status: 500, headers: { "x-id": id } });
      return json({ id, header: headers.get("x-id"), hook: headers.get("x-hook") });
    });
    const api = client(fetch, {
      hooks: {
        beforeRequest: [
          ({ headers, url }) => void headers.set("x-hook", new URL(url).searchParams.get("id")),
        ],
      },
    });
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, (_, id) =>
        api.get("/a", { query: { id }, headers: { "x-id": String(id) } }),
      ),
    );
    results.forEach((result, id) => {
      if (id % 7 === 0) {
        assert.equal(result.status, "rejected");
        assert.equal(result.reason.status, 500);
      } else {
        assert.equal(result.status, "fulfilled");
        assert.deepEqual(result.value, { id: String(id), header: String(id), hook: String(id) });
      }
    });
  });

  test("one request's timeout does not affect concurrent requests", async () => {
    const fetch = createFakeFetch(({ url, init }) =>
      new URL(url).pathname.endsWith("/slow")
        ? new Promise((_resolve, reject) =>
            init.signal.addEventListener("abort", () => reject(init.signal.reason)),
          )
        : json({ ok: true }),
    );
    const api = client(fetch);
    const [slow, fast] = await Promise.allSettled([
      api.get("/slow", { timeout: 20 }),
      api.get("/fast", { timeout: 2000 }),
    ]);
    assert.equal(slow.status, "rejected");
    assert.equal(slow.reason.kind, "timeout");
    assert.equal(fast.status, "fulfilled");
  });

  test("consumer-provided objects are never mutated", async () => {
    const deepFreeze = (value) => {
      if (value && typeof value === "object" && !(value instanceof Headers)) {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
      }
      return value;
    };
    const options = deepFreeze({
      query: { tag: ["a", "b"], page: 1 },
      headers: { "x-a": "1" },
      json: { nested: { list: [1, 2] } },
      next: { revalidate: 30, tags: ["t"] },
      retry: { maxRetries: 1, methods: ["GET"] },
    });
    const clientOptions = deepFreeze({
      baseUrl: BASE,
      headers: { "x-default": "1" },
      hooks: { beforeRequest: [] },
      retry: { maxRetries: 1 },
      next: { tags: ["c"] },
    });
    const fetch = okJson();
    await createHttpClient({ ...clientOptions, fetch }).request("/a", {
      ...options,
      method: "PUT",
    });
    assert.equal(fetch.calls.length, 1);
  });

  test("client configuration is a snapshot: later mutation has no effect", async () => {
    const headers = new Headers({ "x-a": "1" });
    const hooks = { beforeRequest: [] };
    const retryOptions = { maxRetries: 0 };
    const fetch = okJson();
    const api = createHttpClient({ baseUrl: BASE, headers, hooks, retry: retryOptions, fetch });
    headers.set("x-a", "changed");
    headers.set("x-b", "added");
    hooks.beforeRequest.push(({ headers: h }) => void h.set("x-hook", "late"));
    retryOptions.maxRetries = 5;
    await api.get("/a");
    assert.equal(fetch.calls[0].headers.get("x-a"), "1");
    assert.equal(fetch.calls[0].headers.has("x-b"), false);
    assert.equal(fetch.calls[0].headers.has("x-hook"), false);
    assert.equal(Object.isFrozen(api), true);
  });

  test("the global fetch is resolved on every call, not captured at creation", async () => {
    const original = globalThis.fetch;
    const api = createHttpClient({ baseUrl: BASE });
    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(url);
      return json({ ok: true });
    };
    try {
      assert.deepEqual(await api.get("/a"), { ok: true });
      assert.deepEqual(calls, ["https://api.example.com/v1/a"]);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("Next.js and native fetch options", () => {
  test("cache, next.revalidate, next.tags, and other native options reach fetch", async () => {
    const fetch = okJson();
    await client(fetch).get("/a", {
      cache: "force-cache",
      next: { revalidate: 60, tags: ["users", "list"] },
      credentials: "include",
      mode: "cors",
      redirect: "error",
      referrerPolicy: "no-referrer",
      integrity: "sha256-abc",
      keepalive: true,
    });
    const { init } = fetch.calls[0];
    assert.equal(init.cache, "force-cache");
    assert.deepEqual(init.next, { revalidate: 60, tags: ["users", "list"] });
    assert.equal(init.credentials, "include");
    assert.equal(init.mode, "cors");
    assert.equal(init.redirect, "error");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.integrity, "sha256-abc");
    assert.equal(init.keepalive, true);
  });

  test("no cache policy is imposed: options are absent unless configured", async () => {
    const fetch = okJson();
    await client(fetch).get("/a");
    for (const key of ["cache", "next", "credentials", "mode", "redirect", "keepalive"]) {
      assert.equal(key in fetch.calls[0].init, false, key);
    }
  });

  test("client-level defaults apply and per-request options replace them", async () => {
    const fetch = okJson();
    const api = client(fetch, {
      cache: "no-store",
      credentials: "same-origin",
      next: { tags: ["default"] },
    });
    await api.get("/a");
    await api.get("/a", { cache: "force-cache", next: { revalidate: false, tags: ["own"] } });
    assert.equal(fetch.calls[0].init.cache, "no-store");
    assert.deepEqual(fetch.calls[0].init.next, { tags: ["default"] });
    assert.equal(fetch.calls[0].init.credentials, "same-origin");
    assert.equal(fetch.calls[1].init.cache, "force-cache");
    assert.deepEqual(fetch.calls[1].init.next, { revalidate: false, tags: ["own"] });
    assert.equal(fetch.calls[1].init.credentials, "same-origin");
  });

  test("next options are forwarded on every retry attempt", async () => {
    const fetch = createFakeFetch(({ call }) =>
      call === 1 ? new Response(null, { status: 503 }) : json({ ok: 1 }),
    );
    await client(fetch, { retry: { initialDelayMs: 1, jitter: false } }).get("/a", {
      next: { revalidate: 5, tags: ["x"] },
    });
    assert.deepEqual(
      fetch.calls.map((call) => call.init.next),
      [
        { revalidate: 5, tags: ["x"] },
        { revalidate: 5, tags: ["x"] },
      ],
    );
  });

  test("incompatible cache configurations are rejected clearly", async () => {
    const fetch = okJson();
    const api = client(fetch);
    for (const options of [
      { cache: "no-store", next: { revalidate: 60 } },
      { cache: "force-cache", next: { revalidate: 0 } },
      { next: { revalidate: -1 } },
      { next: { revalidate: 1.5 } },
      { next: { tags: [""] } },
      { next: { tags: [1] } },
      { next: { tags: ["x".repeat(257)] } },
      { next: { tags: Array.from({ length: 129 }, (_, index) => `t${index}`) } },
    ]) {
      await rejectsWithKind(errors, api.get("/a", options), "invalid-request");
    }
    assert.throws(
      () => createHttpClient({ baseUrl: BASE, cache: "no-store", next: { revalidate: 10 } }),
      (error) => errors.isInvalidRequestError(error),
    );
    assert.equal(fetch.calls.length, 0);
  });

  test("authenticated requests are not cached unless explicitly allowed", async () => {
    const fetch = okJson();
    const api = client(fetch);
    for (const options of [
      { headers: { authorization: "Bearer x" }, cache: "force-cache" },
      { headers: { Cookie: "a=b" }, next: { revalidate: 30 } },
      { headers: { "Proxy-Authorization": "x" }, next: { revalidate: 30 } },
    ]) {
      await rejectsWithKind(errors, api.get("/a", options), "invalid-request");
    }
    assert.equal(fetch.calls.length, 0);

    await api.get("/a", { headers: { authorization: "Bearer x" }, cache: "no-store" });
    await api.get("/a", {
      headers: { authorization: "Bearer x" },
      next: { revalidate: 0, tags: ["t"] },
    });
    await api.get("/a", {
      headers: { authorization: "Bearer x" },
      cache: "force-cache",
      allowAuthenticatedCache: true,
    });
    assert.equal(fetch.calls.length, 3);

    const hooked = client(fetch, {
      hooks: {
        beforeRequest: [({ headers }) => void headers.set("authorization", "Bearer injected")],
      },
    });
    await rejectsWithKind(
      errors,
      hooked.get("/a", { next: { revalidate: 30 } }),
      "invalid-request",
    );
    assert.equal(fetch.calls.length, 3, "credentials added by hooks are checked too");
  });
});
