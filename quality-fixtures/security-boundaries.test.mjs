// Structural security guarantees (P11):
//   - security headers come from one configuration, wired into next.config.ts and the Proxy, and the
//     nonce is read only in nonce mode (static rendering is preserved by default);
//   - server-only modules are guarded, and client code never imports them;
//   - error boundaries never render `error.message` or stacks, global-error needs no providers, and
//     error pages are localized from the catalogs;
//   - no sanitizer or security-wrapper packages; Sentry stays optional (not a dependency; OTel is P14);
//   - CI runs the dependency audit and secret scanning with narrow, documented exceptions.
// ESLint fixtures (cases/template/src/**/security-*) cover the prohibited code patterns.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, importSource, overlayRoot, templateRoot } from "./i18n-harness.mjs";

const { locales } = await importSource("i18n/config.ts");

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(file, "utf8");
const rel = (file) => path.relative(repoRoot, file);
const templateSrc = path.join(templateRoot, "src");
const readTemplate = (file) => read(path.join(templateSrc, file));

function sourcesIn(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

const allSources = [
  ...sourcesIn(templateSrc),
  ...(hasOverlay ? sourcesIn(path.join(overlayRoot, "src")) : []),
];
const isClient = (source) => /^(?:\/\/[^\n]*\n|\s)*["']use client["']/.test(source);
/** Source without comments, so documentation may name what the code must not do. */
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("security header wiring", () => {
  test("next.config.ts sends the centralized headers and hides the framework banner", () => {
    const config = read(path.join(templateRoot, "next.config.ts"));
    assert.match(config, /poweredByHeader: false/);
    assert.match(config, /source: "\/:path\*", headers: buildSecurityHeaders\(securityConfig\)/);
    assert.doesNotMatch(config, /Content-Security-Policy|unsafe-inline/, "no inline policy copies");
  });

  test("the Proxy builds a nonce policy only in nonce mode", () => {
    const proxy = readTemplate("proxy.ts");
    assert.match(
      proxy,
      /securityConfig\.cspMode === "nonce"\s*\?\s*\(\) => buildNonceCspHeaders\(securityConfig, createNonce\(\)\)\s*:\s*undefined/,
    );
  });

  test("the locale layout reads the nonce only in nonce mode and passes it to next-themes", () => {
    const layout = readTemplate("app/[locale]/layout.tsx");
    assert.match(
      layout,
      /const nonce = securityConfig\.cspMode === "nonce" \? await getCspNonce\(\) : undefined;/,
    );
    assert.match(layout, /<AppProviders[^>]*nonce=\{nonce\}/);
    assert.match(readTemplate("providers/app-providers.tsx"), /<ThemeProvider nonce=\{nonce\}>/);
    assert.match(readTemplate("providers/theme-provider.tsx"), /nonce=\{nonce\}/);
  });

  test("CSP keywords and nonces are produced in one module", () => {
    for (const file of allSources) {
      if (file.endsWith(path.join("lib", "security", "csp.ts"))) continue;
      assert.doesNotMatch(code(read(file)), /'unsafe-(inline|eval)'|'strict-dynamic'/, rel(file));
    }
  });

  test("the environment documents the CSP settings with safe defaults", () => {
    const env = read(path.join(templateRoot, ".env.example"));
    for (const name of ["CSP_MODE", "CSP_REPORT_ONLY", "CSP_REPORT_URI"]) {
      assert.match(env, new RegExp(`^${name}=$`, "m"), name);
    }
  });
});

describe("server/client boundaries", () => {
  test("server modules of the security and error layers import server-only first", () => {
    for (const file of ["lib/security/nonce.server.ts", "lib/errors/server.ts"]) {
      assert.match(readTemplate(file), /^import "server-only";/, file);
    }
  });

  test("pure security and error modules do not touch request state or server configuration", () => {
    for (const file of [
      "lib/security/csp.ts",
      "lib/security/headers.ts",
      "lib/errors/normalize.ts",
      "lib/errors/redaction.ts",
      "config/security.ts",
    ]) {
      assert.doesNotMatch(
        readTemplate(file),
        /^import [^;]*["'](server-only|next\/headers|[^"']*env\.server|[^"']*lib\/auth[^"']*)["']/m,
        file,
      );
    }
  });

  test("client modules never import server error helpers, the nonce reader, or server env", () => {
    for (const file of allSources) {
      const source = read(file);
      if (!isClient(source)) continue;
      assert.doesNotMatch(
        source,
        /from "@\/(lib\/errors\/server|lib\/security\/nonce\.server|config\/env\.server|config\/security)"/,
        rel(file),
      );
    }
  });
});

describe("error boundaries", () => {
  const boundaries = allSources.filter((file) => /(^|\/)(global-)?error\.tsx$/.test(file));

  test("every boundary is a Client Component that never renders messages or stacks", () => {
    assert.ok(boundaries.length >= 2, "template boundaries exist");
    for (const file of [
      ...boundaries,
      path.join(templateSrc, "components/shared/feedback/route-error.tsx"),
    ]) {
      const source = read(file);
      assert.ok(isClient(source), rel(file));
      assert.doesNotMatch(
        code(source),
        /error\.(message|stack|cause)|String\(error\)|JSON\.stringify\(error/,
        rel(file),
      );
    }
  });

  test("global-error owns the document and uses no providers or request APIs", () => {
    const source = readTemplate("app/global-error.tsx");
    assert.match(source, /<html lang=\{locale\} dir=\{getLocaleDirection\(locale\)\}>/);
    assert.match(source, /import "@\/styles\/globals\.css";/);
    assert.doesNotMatch(source, /next-intl|Provider|next\/headers|useTranslations/);
    const messages = readTemplate("i18n/global-error-messages.ts");
    for (const locale of locales) {
      assert.match(messages, new RegExp(`messages/${locale}/errors\\.json`), locale);
      assert.match(messages, new RegExp(`messages/${locale}/common\\.json`), locale);
    }
  });

  test("route errors are localized by kind and offer retry only when recoverable", () => {
    const source = readTemplate("components/shared/feedback/route-error.tsx");
    assert.match(source, /const safe = toSafeError\(error\);/);
    assert.match(source, /onRetry=\{safe\.retryable \? retry : undefined\}/);
    assert.match(source, /reference=\{errorReference\(safe\)\}/);
    assert.match(source, /isRouteErrorKind\(safe\.kind\) \? text\.kinds\[safe\.kind\] : text/);
    assert.doesNotMatch(source, /next-intl/, "shared components stay locale-agnostic");
    const labels = readTemplate("i18n/labels.ts");
    assert.match(labels, /export function useRouteErrorLabels\(\)/);
    for (const boundary of boundaries.filter((file) => file.endsWith(`${path.sep}error.tsx`))) {
      assert.match(read(boundary), /labels=\{labels\}/, `${rel(boundary)} passes localized labels`);
    }
    for (const locale of ["en", "tr"]) {
      const catalog = JSON.parse(read(path.join(templateRoot, "messages", locale, "errors.json")));
      for (const kind of [
        "network",
        "timeout",
        "unavailable",
        "rateLimited",
        "unauthenticated",
        "forbidden",
      ]) {
        assert.ok(
          catalog.kinds[kind].title && catalog.kinds[kind].description,
          `${locale}:${kind}`,
        );
      }
      assert.ok(catalog.global.documentTitle && catalog.global.description, locale);
    }
  });

  test("the root loading boundary stays absent so notFound() and redirects keep their status", () => {
    assert.equal(existsSync(path.join(templateSrc, "app/loading.tsx")), false);
    assert.equal(existsSync(path.join(templateSrc, "app/[locale]/loading.tsx")), false);
  });
});

describe("dependencies", () => {
  test("no sanitizer, Sentry, or security wrapper was added as a hard dependency", () => {
    const pkg = JSON.parse(read(path.join(templateRoot, "package.json")));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const name of names) {
      assert.doesNotMatch(
        name,
        /sanitize|dompurify|xss|helmet|csp|@sentry|datadog|newrelic|bugsnag|rollbar/i,
        name,
      );
    }
  });
});

describe("CI security tooling", () => {
  const workflow = read(path.join(repoRoot, ".github/workflows/ci.yml"));

  test("the dependency audit fails on high and critical advisories", () => {
    assert.match(workflow, /run: pnpm audit --audit-level=high/);
  });

  test("secret scanning uses a checksum-verified gitleaks release over the full history", () => {
    assert.match(workflow, /fetch-depth: 0/);
    assert.match(workflow, /GITLEAKS_VERSION: "\d+\.\d+\.\d+"/);
    assert.match(workflow, /GITLEAKS_SHA256: "[0-9a-f]{64}"/);
    assert.match(workflow, /sha256sum --check --strict/);
    assert.match(
      workflow,
      /gitleaks" git --redact --no-banner --exit-code 1 --config \.gitleaks\.toml \./,
    );
  });

  test("security tests run in CI", () => {
    assert.match(workflow, /run: pnpm run test:security/);
  });

  test("secret-scanning exceptions are limited to synthetic test values in named files", () => {
    const config = read(path.join(repoRoot, ".gitleaks.toml"));
    assert.match(config, /useDefault = true/);
    assert.match(config, /condition = "AND"/);
    assert.doesNotMatch(config, /paths = \[[^\]]*'''\.\*'''/);
    assert.doesNotMatch(config, /stopwords|\[\[rules\]\]/, "default rules are not weakened");
  });
});
