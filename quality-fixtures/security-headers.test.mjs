// Security headers and Content Security Policy (P11) that must hold without a browser:
//   - configuration defaults to the static strategy, enforces the policy, and validates its inputs;
//   - the static policy allows inline scripts only in script-src (prerendered HTML has no nonce),
//     never eval in production, and keeps object, base, form, and frame restrictions strict;
//   - the nonce policy uses a fresh CSPRNG nonce with 'strict-dynamic' and no inline allowance;
//   - additional sources must be exact origins (no wildcards, schemes, keywords, or injection);
//   - HSTS and upgrade-insecure-requests apply to https production deployments only;
//   - report-only rollout switches the header name and declares the reporting endpoint;
//   - the Proxy overwrites client-supplied nonce headers and forwards them to rendering.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource, loadI18nPackages } from "./i18n-harness.mjs";

const { resolveSecurityConfig } = await importSource("config/security.ts");
const csp = await importSource("lib/security/csp.ts");
const headers = await importSource("lib/security/headers.ts");
const { createLocaleProxy } = await importSource("i18n/proxy.ts");
const { nextServer } = await loadI18nPackages();

const production = (overrides = {}) =>
  resolveSecurityConfig({ NODE_ENV: "production", ...overrides });
const directivesOf = (policy) =>
  new Map(
    policy.split("; ").map((part) => {
      const [name, ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
const headerMap = (entries) => new Map(entries.map(({ key, value }) => [key, value]));

describe("configuration", () => {
  test("defaults to an enforced static policy without HSTS", () => {
    const config = resolveSecurityConfig({});
    assert.equal(config.cspMode, "static");
    assert.equal(config.reportOnly, false);
    assert.equal(config.reportUri, undefined);
    assert.equal(config.https, false);
    assert.equal(config.isDevelopment, true);
  });

  test("https applies only to production builds with an https application URL", () => {
    assert.equal(production({ NEXT_PUBLIC_APP_URL: "https://example.com" }).https, true);
    assert.equal(production({ NEXT_PUBLIC_APP_URL: "http://example.com" }).https, false);
    assert.equal(production().https, false);
    assert.equal(
      resolveSecurityConfig({ NODE_ENV: "development", NEXT_PUBLIC_APP_URL: "https://x.io" }).https,
      false,
    );
  });

  test("invalid modes and report URIs fail the build without echoing values", () => {
    assert.throws(() => resolveSecurityConfig({ CSP_MODE: "off" }), /CSP_MODE/);
    for (const uri of [
      "javascript:alert(1)",
      "http://reports.example.com/csp",
      "//reports.example.com",
      "https://user:pass@reports.example.com",
      "/csp; script-src *",
      "https://reports.example.com/a,b",
    ]) {
      assert.throws(
        () => resolveSecurityConfig({ CSP_REPORT_URI: uri }),
        (error) => /CSP_REPORT_URI/.test(error.message) && !error.message.includes(uri),
        uri,
      );
    }
    assert.equal(
      resolveSecurityConfig({ CSP_REPORT_URI: "/api/csp-report" }).reportUri,
      "/api/csp-report",
    );
  });

  test("an absolute public API origin is added to connect-src; relative URLs are same-origin", () => {
    const config = production({
      NEXT_PUBLIC_APP_URL: "https://example.com",
      NEXT_PUBLIC_API_BASE_URL: "https://api.example.com/v1",
    });
    assert.deepEqual(config.additionalSources["connect-src"], ["https://api.example.com"]);
    assert.deepEqual(
      production({ NEXT_PUBLIC_API_BASE_URL: "/api" }).additionalSources["connect-src"],
      [],
    );
  });
});

describe("static policy", () => {
  const policy = csp.buildContentSecurityPolicy({ config: production() });
  const directives = directivesOf(policy);

  test("matches the documented production policy", () => {
    assert.equal(
      policy,
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "media-src 'self'",
        "frame-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; "),
    );
  });

  test("never allows eval, wildcards, or inline code outside script and style", () => {
    assert.doesNotMatch(policy, /unsafe-eval|unsafe-hashes|\*/);
    for (const [name, sources] of directives) {
      if (name !== "script-src" && name !== "style-src") {
        assert.ok(!sources.includes("'unsafe-inline'"), name);
      }
      assert.ok(!sources.includes("https:") && !sources.includes("http:"), name);
    }
    assert.deepEqual(directives.get("object-src"), ["'none'"]);
    assert.deepEqual(directives.get("base-uri"), ["'none'"]);
    assert.deepEqual(directives.get("frame-ancestors"), ["'none'"]);
    assert.deepEqual(directives.get("form-action"), ["'self'"]);
  });

  test("development adds 'unsafe-eval' to script-src only", () => {
    const development = directivesOf(
      csp.buildContentSecurityPolicy({ config: resolveSecurityConfig({}) }),
    );
    assert.ok(development.get("script-src").includes("'unsafe-eval'"));
    for (const [name, sources] of development) {
      if (name !== "script-src") assert.ok(!sources.includes("'unsafe-eval'"), name);
    }
  });

  test("upgrade-insecure-requests and reporting are added only when configured", () => {
    assert.ok(!directives.has("upgrade-insecure-requests"));
    const secure = directivesOf(
      csp.buildContentSecurityPolicy({
        config: production({
          NEXT_PUBLIC_APP_URL: "https://example.com",
          CSP_REPORT_URI: "https://reports.example.com/csp",
        }),
      }),
    );
    assert.deepEqual(secure.get("upgrade-insecure-requests"), []);
    assert.deepEqual(secure.get("report-uri"), ["https://reports.example.com/csp"]);
    assert.deepEqual(secure.get("report-to"), [csp.CSP_REPORT_GROUP]);
  });
});

describe("nonce policy", () => {
  const config = production({ CSP_MODE: "nonce" });

  test("uses the nonce with 'strict-dynamic' and no inline script allowance", () => {
    const nonce = csp.createNonce();
    const scriptSrc = directivesOf(csp.buildContentSecurityPolicy({ config, nonce })).get(
      "script-src",
    );
    assert.deepEqual(scriptSrc, ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"]);
  });

  test("rejects missing, malformed, and injecting nonces", () => {
    for (const nonce of [undefined, "", "short", "abc'; script-src *", "a".repeat(200), "ab cd"]) {
      assert.throws(() => csp.buildContentSecurityPolicy({ config, nonce }), /nonce/, nonce);
    }
  });

  test("nonces are 128-bit, base64, and unique", () => {
    const nonces = new Set(Array.from({ length: 2000 }, () => csp.createNonce()));
    assert.equal(nonces.size, 2000);
    for (const nonce of nonces) {
      assert.ok(csp.isValidNonce(nonce), nonce);
      assert.equal(Buffer.from(nonce, "base64").length, 16);
    }
  });
});

describe("additional sources", () => {
  test("only exact http(s) origins are accepted", () => {
    for (const source of ["https://cdn.example.com", "http://localhost:4000"]) {
      assert.doesNotThrow(() => csp.assertExactSource("img-src", source), source);
    }
    for (const source of [
      "*",
      "https:",
      "data:",
      "'unsafe-inline'",
      "'unsafe-eval'",
      "https://*.example.com",
      "https://example.com/path",
      "https://example.com; script-src *",
      "https://example.com 'unsafe-inline'",
      "javascript:alert(1)",
      "HTTPS://EXAMPLE.COM",
    ]) {
      assert.throws(() => csp.assertExactSource("img-src", source), /exact/, source);
    }
  });
});

describe("headers", () => {
  test("static mode sends the policy and the baseline headers, without HSTS on http", () => {
    const map = headerMap(headers.buildSecurityHeaders(production()));
    assert.equal(map.get("X-Content-Type-Options"), "nosniff");
    assert.equal(map.get("Referrer-Policy"), "strict-origin-when-cross-origin");
    assert.equal(map.get("X-Frame-Options"), "DENY");
    assert.equal(map.get("Cross-Origin-Opener-Policy"), "same-origin");
    assert.match(map.get("Permissions-Policy"), /camera=\(\).*microphone=\(\)/);
    assert.doesNotMatch(map.get("Permissions-Policy"), /\*|self/);
    assert.ok(map.get("Content-Security-Policy").startsWith("default-src 'self'"));
    assert.ok(!map.has("Strict-Transport-Security"));
    assert.ok(!map.has("Content-Security-Policy-Report-Only"));
  });

  test("https deployments add HSTS without subdomains or preload by default", () => {
    const map = headerMap(
      headers.buildSecurityHeaders(production({ NEXT_PUBLIC_APP_URL: "https://example.com" })),
    );
    assert.equal(map.get("Strict-Transport-Security"), "max-age=31536000");
  });

  test("report-only rollout switches the header name and declares the endpoint", () => {
    const map = headerMap(
      headers.buildSecurityHeaders(
        production({ CSP_REPORT_ONLY: "true", CSP_REPORT_URI: "/api/csp-report" }),
      ),
    );
    assert.ok(!map.has("Content-Security-Policy"));
    assert.match(map.get("Content-Security-Policy-Report-Only"), /report-uri \/api\/csp-report/);
    assert.equal(map.get("Reporting-Endpoints"), 'csp-endpoint="/api/csp-report"');
  });

  test("nonce mode leaves the policy to the Proxy", () => {
    const config = production({ CSP_MODE: "nonce" });
    const map = headerMap(headers.buildSecurityHeaders(config));
    assert.ok(!map.has("Content-Security-Policy"));
    assert.equal(map.get("X-Content-Type-Options"), "nosniff");
    const scoped = headers.buildNonceCspHeaders(config, "c29tZS1yYW5kb20tbm9uY2U=");
    assert.equal(scoped.request["x-nonce"], "c29tZS1yYW5kb20tbm9uY2U=");
    assert.equal(
      scoped.request["Content-Security-Policy"],
      scoped.response["Content-Security-Policy"],
    );
    assert.equal(scoped.response["x-nonce"], undefined, "the nonce header is not echoed");
  });
});

describe("Proxy nonce plumbing", () => {
  const { NextRequest } = nextServer;
  const config = production({ CSP_MODE: "nonce" });
  let nonce;
  const proxy = createLocaleProxy({
    scopedHeaders: () => {
      nonce = csp.createNonce();
      return headers.buildNonceCspHeaders(config, nonce);
    },
    responseHeaders: () => ({ "X-Robots-Tag": "noindex" }),
  });

  test("each request gets its own nonce, forwarded to rendering and sent to the browser", () => {
    const first = proxy(new NextRequest("https://example.com/en"));
    const firstNonce = nonce;
    const second = proxy(new NextRequest("https://example.com/en"));
    assert.notEqual(firstNonce, nonce);
    assert.match(
      first.headers.get("content-security-policy"),
      new RegExp(`'nonce-${escape(firstNonce)}'`),
    );
    assert.equal(first.headers.get("x-middleware-request-x-nonce"), firstNonce);
    assert.match(
      first.headers.get("x-middleware-request-content-security-policy"),
      /'strict-dynamic'/,
    );
    assert.equal(first.headers.get("x-robots-tag"), "noindex");
    assert.equal(second.headers.get("x-middleware-request-x-nonce"), nonce);
  });

  test("client-supplied nonce and policy headers are replaced", () => {
    const response = proxy(
      new NextRequest("https://example.com/tr", {
        headers: {
          "x-nonce": "attacker-controlled-nonce-value",
          "content-security-policy": "script-src *",
        },
      }),
    );
    assert.equal(response.headers.get("x-middleware-request-x-nonce"), nonce);
    assert.doesNotMatch(response.headers.get("x-middleware-request-content-security-policy"), /\*/);
  });

  test("locale redirects carry the policy too", () => {
    const response = proxy(new NextRequest("https://example.com/"));
    assert.equal(response.status, 307);
    assert.match(response.headers.get("content-security-policy"), /'strict-dynamic'/);
  });
});

function escape(value) {
  return value.replace(/[+/=]/g, (character) => `\\${character}`);
}
