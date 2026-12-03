// Error handling and security regressions (P11) that must hold without a browser:
//   - `toSafeError` keeps only fields that are safe by construction (ApiError, AuthenticationError)
//     and replaces every other message, stack, and property with generic text;
//   - request ids and Next.js digests survive as support references;
//   - Route Handler responses are RFC 9457 documents the HTTP client parses back, never cached;
//   - Server Action results are serializable, and redirect()/notFound() keep their control flow;
//   - redaction masks credentials, tokens, sensitive headers, and URL secrets, survives cycles, and
//     cannot pollute prototypes;
//   - XSS, open-redirect, and CSRF test vectors are rejected by the P6–P10 protections.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { pathToFileURL } from "node:url";

import { importSource } from "./i18n-harness.mjs";
import { srcRoot } from "./state-harness.mjs";

const { ApiError, createHttpError } = await importSource("lib/api/errors.ts");
const { AuthenticationError } = await importSource("lib/auth/errors.ts");
const { toSafeError, errorReference, kindForStatus } =
  await importSource("lib/errors/normalize.ts");
const redaction = await importSource("lib/errors/redaction.ts");
const server = await importSource("lib/errors/server.ts");
const { resetErrorReportDedupeForTests } = await importSource("lib/monitoring/report-error.ts");
const { serializeJsonLd } = await importSource("lib/seo/structured-data.ts");
const { sanitizeRedirectPath } = await importSource("lib/auth/redirects.ts");
const { verifyCsrfRequest } = await importSource("lib/auth/server/csrf.ts");

writeFileSync(
  path.join(srcRoot, "__next-navigation.mjs"),
  'export { redirect, notFound } from "next/navigation";\n',
);
const { redirect, notFound } = await import(
  pathToFileURL(path.join(srcRoot, "__next-navigation.mjs")).href
);

const SECRET = "synthetic-credential-0001";
const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl";

let logged;
let originalConsoleError;
beforeEach(() => {
  resetErrorReportDedupeForTests();
  logged = [];
  originalConsoleError = console.error;
  console.error = (...args) => logged.push(args);
});
afterEach(() => {
  console.error = originalConsoleError;
});

function controlFlow(signal) {
  try {
    signal();
  } catch (error) {
    return error;
  }
  throw new Error("expected a control-flow error");
}

describe("toSafeError", () => {
  test("unknown errors become generic: no message, stack, or properties", () => {
    const error = Object.assign(new Error(`DB password=${SECRET} at /srv/app/db.ts`), {
      query: "SELECT * FROM users",
    });
    const safe = toSafeError(error);
    assert.deepEqual(safe, {
      kind: "unexpected",
      status: 500,
      message: "An unexpected error occurred.",
      retryable: true,
      fieldErrors: [],
    });
    const json = JSON.stringify(safe);
    assert.ok(!json.includes(SECRET) && !json.includes("/srv/") && !json.includes("SELECT"));
    for (const value of ["boom", 42, null, undefined, { message: SECRET }]) {
      assert.equal(toSafeError(value).message, "An unexpected error occurred.");
    }
  });

  test("Next.js digests are kept as references; malformed digests are dropped", () => {
    const safe = toSafeError(Object.assign(new Error("hidden"), { digest: "2954613417" }));
    assert.equal(safe.kind, "server");
    assert.equal(safe.digest, "2954613417");
    assert.equal(errorReference(safe), "2954613417");
    assert.equal(toSafeError({ digest: "<script>" }).digest, undefined);
  });

  test("ApiError fields map to kinds, keep request ids, and drop causes", () => {
    const forbidden = toSafeError(
      new ApiError({ kind: "http", status: 403, requestId: "req-1", cause: new Error(SECRET) }),
    );
    assert.equal(forbidden.kind, "forbidden");
    assert.equal(forbidden.retryable, false);
    assert.equal(errorReference(forbidden), "req-1");
    assert.ok(!JSON.stringify(forbidden).includes(SECRET));
    assert.equal(toSafeError(new ApiError({ kind: "network" })).retryable, true);
    assert.equal(toSafeError(new ApiError({ kind: "timeout" })).status, 504);
    assert.equal(toSafeError(new ApiError({ kind: "parse" })).kind, "unexpected");
    const unavailable = toSafeError(
      new ApiError({ kind: "http", status: 503, retryAfterMs: 2000 }),
    );
    assert.deepEqual(
      [unavailable.kind, unavailable.retryable, unavailable.retryAfterMs],
      ["unavailable", true, 2000],
    );
  });

  test("AuthenticationError is recognized by its brand; CSRF rejections are forbidden", () => {
    const csrf = toSafeError(new AuthenticationError({ kind: "csrf-rejected", cause: SECRET }));
    assert.deepEqual([csrf.kind, csrf.status, csrf.retryable], ["forbidden", 403, false]);
    assert.equal(
      toSafeError(new AuthenticationError({ kind: "unauthenticated" })).kind,
      "unauthenticated",
    );
    assert.equal(toSafeError(new AuthenticationError({ kind: "unavailable" })).retryable, true);
  });

  test("statuses map to stable kinds", () => {
    assert.deepEqual([400, 401, 403, 404, 409, 422, 429, 500, 502, 418].map(kindForStatus), [
      "validation",
      "unauthenticated",
      "forbidden",
      "not-found",
      "conflict",
      "validation",
      "rate-limited",
      "server",
      "unavailable",
      "unexpected",
    ]);
  });
});

describe("Route Handler error responses", () => {
  test("safe Problem Details, never cached, with the request id echoed", async () => {
    const response = server.errorResponse(
      new ApiError({
        kind: "http",
        status: 422,
        code: "VALIDATION_FAILED",
        fieldErrors: [{ field: "email", message: "Enter a valid email." }],
      }),
      { requestId: "incoming-42" },
    );
    assert.equal(response.status, 422);
    assert.equal(response.headers.get("content-type"), "application/problem+json");
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(response.headers.get("x-request-id"), "incoming-42");
    const body = await response.json();
    assert.deepEqual(body, {
      type: "about:blank",
      title: "The submitted data could not be processed.",
      status: 422,
      code: "VALIDATION_FAILED",
      requestId: "incoming-42",
      retryable: false,
      errors: [{ field: "email", message: "Enter a valid email." }],
    });
    assert.equal(logged.length, 0, "client errors are not logged");
  });

  test("the HTTP client reads the response back into an equivalent ApiError", async () => {
    const response = server.errorResponse(
      new AuthenticationError({ kind: "unauthorized", code: "NO_ACCESS", requestId: "r-9" }),
    );
    const parsed = createHttpError({
      status: response.status,
      headers: response.headers,
      body: await response.json(),
      requestIdHeader: "x-request-id",
      retryAfterMs: undefined,
      adapter: undefined,
    });
    assert.deepEqual([parsed.status, parsed.code, parsed.requestId], [403, "NO_ACCESS", "r-9"]);
  });

  test("unexpected failures are generic for the client and redacted in the server log", async () => {
    const error = new Error(`upstream rejected Authorization: Bearer ${SECRET}`);
    const response = server.errorResponse(error, { operation: "projects.create" });
    const text = await response.text();
    assert.equal(response.status, 500);
    assert.ok(!text.includes(SECRET) && !text.includes("upstream") && !text.includes("at "));
    assert.equal(logged.length, 1);
    const log = JSON.stringify(logged[0]);
    assert.ok(log.includes("projects.create"));
    assert.ok(!log.includes(SECRET), "the log is redacted");
    assert.ok(log.includes("[REDACTED]"));
  });

  test("retry-after is derived from the safe error", () => {
    const response = server.errorResponse(
      new ApiError({ kind: "http", status: 429, retryAfterMs: 1500 }),
    );
    assert.equal(response.headers.get("retry-after"), "2");
  });

  test("redirect() and notFound() are rethrown, not converted", () => {
    for (const signal of [() => redirect("/en/login"), () => notFound()]) {
      const error = controlFlow(signal);
      assert.throws(
        () => server.errorResponse(error),
        (thrown) => thrown === error,
      );
    }
  });

  test("incoming request ids are validated before use", () => {
    const valid = server.requestIdFrom(
      new Request("https://x.io", { headers: { "x-request-id": "abc-123" } }),
    );
    const invalid = server.requestIdFrom(
      new Request("https://x.io", { headers: { "x-request-id": "<script>alert(1)</script>" } }),
    );
    assert.deepEqual([valid, invalid], ["abc-123", undefined]);
  });
});

describe("Server Action results", () => {
  test("success and failure are serializable results", async () => {
    assert.deepEqual(await server.runAction(async () => ({ id: 1 })), {
      ok: true,
      data: { id: 1 },
    });
    const failed = await server.runAction(async () => {
      throw new ApiError({ kind: "http", status: 409, code: "DUPLICATE" });
    });
    assert.equal(failed.ok, false);
    assert.deepEqual([failed.error.kind, failed.error.code], ["conflict", "DUPLICATE"]);
    assert.deepEqual(JSON.parse(JSON.stringify(failed)), failed);
  });

  test("unexpected failures are generic and logged once", async () => {
    const failed = await server.runAction(async () => {
      throw new Error(SECRET);
    });
    assert.deepEqual(failed.error, {
      kind: "unexpected",
      status: 500,
      message: "An unexpected error occurred.",
      retryable: true,
      fieldErrors: [],
    });
    assert.equal(logged.length, 1);
  });

  test("redirect() and notFound() keep their control flow", async () => {
    const redirectError = controlFlow(() => redirect("/en"));
    await assert.rejects(
      server.runAction(async () => {
        throw redirectError;
      }),
      (thrown) => thrown === redirectError,
    );
    await assert.rejects(
      server.runAction(async () => notFound()),
      /NEXT_HTTP_ERROR_FALLBACK;404/,
    );
  });
});

describe("redaction", () => {
  const { redact, redactHeaders, redactText, redactUrl, REDACTED } = redaction;

  test("credential headers are masked; correlation headers are kept", () => {
    const masked = redactHeaders(
      new Headers({
        authorization: `Bearer ${SECRET}`,
        cookie: "__Host-nf_session=abc",
        "x-api-key": SECRET,
        "proxy-authorization": "Basic dXNlcjpwYXNz",
        "x-csrf-token": "token",
        "x-request-id": "req-7",
        accept: "application/json",
      }),
    );
    assert.deepEqual(masked, {
      accept: "application/json",
      authorization: REDACTED,
      cookie: REDACTED,
      "proxy-authorization": REDACTED,
      "x-api-key": REDACTED,
      "x-csrf-token": REDACTED,
      "x-request-id": "req-7",
    });
    assert.deepEqual(redactHeaders({ "Set-Cookie": ["a=1", "b=2"], Host: "x.io" }), {
      "set-cookie": REDACTED,
      host: "x.io",
    });
  });

  test("token shapes are removed from free text", () => {
    const text = redactText(
      `Bearer ${SECRET} then ${JWT} via https://admin:hunter2@db.internal/x?access_token=${SECRET}&page=2`,
    );
    assert.ok(!text.includes(SECRET) && !text.includes(JWT) && !text.includes("hunter2"), text);
    assert.match(text, /page=2/);
  });

  test("URLs lose credentials and sensitive query parameters", () => {
    assert.equal(
      redactUrl("https://user:pw@api.example.com/cb?code=abc&state=xyz&token=t"),
      `https://api.example.com/cb?code=${encodeURIComponent(REDACTED)}&state=xyz&token=${encodeURIComponent(REDACTED)}`,
    );
  });

  test("nested sensitive keys are masked and identifiers kept", () => {
    const result = redact({
      user: { id: "u1", email: "a@b.co", password: "pw", apiKey: "k", accessToken: "t" },
      requestId: "req-1",
      session: { id: "s" },
      list: [{ refreshToken: "r" }],
      url: new URL("https://x.io/?secret=s"),
      when: new Date(0),
      fn: () => {},
    });
    assert.deepEqual(result, {
      user: {
        id: "u1",
        email: "a@b.co",
        password: REDACTED,
        apiKey: REDACTED,
        accessToken: REDACTED,
      },
      requestId: "req-1",
      session: REDACTED,
      list: [{ refreshToken: REDACTED }],
      url: `https://x.io/?secret=${encodeURIComponent(REDACTED)}`,
      when: "1970-01-01T00:00:00.000Z",
    });
  });

  test("prototype keys are dropped and cannot pollute Object.prototype", () => {
    const payload = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},"ok":1}',
    );
    const result = redact(payload);
    assert.deepEqual(Object.keys(result), ["ok"]);
    assert.equal({}.polluted, undefined);
    assert.equal(Object.getPrototypeOf(result), Object.prototype);
  });

  test("errors, cycles, depth, and class instances are bounded and serializable", () => {
    const cyclic = { name: "a" };
    cyclic.self = cyclic;
    const error = new Error(`failed with ${JWT}`, { cause: new Error(`cookie=${SECRET}`) });
    error.config = { headers: { authorization: SECRET } };
    let deep = {};
    const root = deep;
    for (let index = 0; index < 20; index += 1) deep = deep.next = {};
    const result = redact({ cyclic, error, root, map: new Map([["a", 1]]) });
    const json = JSON.stringify(result);
    assert.ok(!json.includes(SECRET) && !json.includes(JWT), json);
    assert.equal(result.cyclic.self, "[Circular]");
    assert.match(json, /\[Truncated\]/);
    assert.equal(result.map, "[Map]");
    assert.equal(result.error.name, "Error");
  });
});

describe("regression vectors", () => {
  test("JSON-LD cannot break out of its script element", () => {
    const payloads = [
      "</script><script>alert(1)</script>",
      "</SCRIPT><img src=x onerror=alert(1)>",
      "<!--<script>",
      "\u2028\u2029",
      "]]><svg onload=alert(1)>",
    ];
    for (const payload of payloads) {
      const json = serializeJsonLd({
        "@context": "https://schema.org",
        "@type": "Thing",
        name: payload,
      });
      assert.ok(!/<\/?script|<!--|<svg|<img/i.test(json), json);
      assert.equal(JSON.parse(json).name, payload, "the escaped document stays valid JSON");
    }
  });

  test("open-redirect vectors fall back to the safe default", () => {
    for (const vector of [
      "https://evil.example",
      "//evil.example",
      "///evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "/%2F%2Fevil.example",
      "/%5Cevil.example",
      "/%252F%252Fevil.example",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "/\t/evil.example",
      "/\n/evil.example",
      " //evil.example",
      "/..//evil.example",
      "/en/../../evil",
      "/login?returnTo=/admin",
      "/tr/logout",
      "https:evil.example",
    ]) {
      assert.equal(sanitizeRedirectPath(vector, { fallback: "/en" }), "/en", vector);
    }
    assert.equal(sanitizeRedirectPath("/en/projects?page=2#top"), "/en/projects?page=2#top");
  });

  test("CSRF: cross-site, missing, null, and foreign origins are rejected", () => {
    const attempt =
      (headers, method = "POST") =>
      () =>
        verifyCsrfRequest({
          method,
          headers: new Headers({ host: "app.example.com", ...headers }),
        });
    assert.throws(
      attempt({ "sec-fetch-site": "cross-site", origin: "http://app.example.com" }),
      /verified/,
    );
    assert.throws(attempt({}), /verified/);
    assert.throws(attempt({ origin: "null" }), /verified/);
    assert.throws(attempt({ origin: "http://evil.example" }), /verified/);
    assert.throws(attempt({ referer: "http://app.example.com.evil.example/x" }), /verified/);
    assert.throws(attempt({ origin: "http://app.example.com" }, "GET"), /POST/);
    assert.doesNotThrow(
      attempt({ origin: "http://app.example.com", "sec-fetch-site": "same-origin" }),
    );
  });
});
