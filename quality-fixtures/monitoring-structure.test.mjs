// Structural guarantees of the P14 observability setup.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, overlayRoot, templateRoot } from "./monitoring-harness.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (relative) => readFileSync(path.join(templateRoot, relative), "utf8");
const templateSrc = path.join(templateRoot, "src");

function sourceFiles(dir = templateSrc) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

const files = sourceFiles().map((file) => ({
  file: path.relative(templateRoot, file),
  content: readFileSync(file, "utf8"),
}));

describe("monitoring structure", () => {
  test("instrumentation.ts registers OTel only through the server helper and exports onRequestError", () => {
    const source = read("src/instrumentation.ts");
    assert.match(source, /export async function register\(/);
    assert.match(source, /export function onRequestError\(/);
    assert.match(source, /registerOpenTelemetry/);
    assert.doesNotMatch(source, /registerOTel/);
    assert.match(source, /reportServerError/);
  });

  test("server-only monitoring modules stay behind server-only", () => {
    for (const file of [
      "src/lib/monitoring/logger.server.ts",
      "src/lib/monitoring/context.server.ts",
      "src/lib/monitoring/otel.server.ts",
      "src/lib/monitoring/report-error.ts",
    ]) {
      assert.match(read(file), /^import "server-only";/, file);
    }
  });

  test("client modules never import server monitoring or Sentry", () => {
    for (const { file, content } of files) {
      if (!/^(?:\/\/[^\n]*\n|\s)*["']use client["']/.test(content)) continue;
      assert.doesNotMatch(
        content,
        /from "@\/(lib\/monitoring\/(logger\.server|context\.server|otel\.server|report-error|sentry)|config\/env\.server)"/,
        file,
      );
      assert.doesNotMatch(content, /@sentry\//, file);
    }
  });

  test("Sentry stays optional and is not a package dependency", () => {
    const pkg = JSON.parse(read("package.json"));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    assert.ok(!names.includes("@sentry/nextjs"));
    assert.ok(names.includes("@vercel/otel"));
    assert.match(read("src/lib/monitoring/sentry.ts"), /@sentry\/nextjs/);
    assert.match(read("src/lib/monitoring/sentry.ts"), /Optional peer/);
  });

  test("Proxy and error helpers share the correlation header", () => {
    assert.match(read("src/i18n/proxy.ts"), /ensureRequestIdHeader/);
    assert.match(read("src/i18n/proxy.ts"), /REQUEST_ID_HEADER/);
    assert.match(read("src/lib/errors/server.ts"), /reportServerError/);
    assert.match(read("src/lib/errors/server.ts"), /REQUEST_ID_HEADER/);
  });

  test("HTTP clients attach monitoring hooks", () => {
    assert.match(read("src/lib/api/server.ts"), /hooks: resolveServerApiHooks\(\)/);
    assert.match(read("src/lib/api/client.ts"), /hooks: resolveClientApiHooks\(\)/);
    for (const runtime of ["server", "client"]) {
      assert.match(read(`src/lib/api/hooks.${runtime}.ts`), /return createApiMonitoringHooks\(/);
    }
    assert.match(read("src/lib/auth/server/api.ts"), /createAuthApiMonitoringHooks/);
    assert.match(read("src/lib/auth/server/auth-api-monitoring.ts"), /createApiMonitoringHooks/);
  });

  test("Web Vitals are gated and the template has no vitals intake route", () => {
    assert.match(read("src/providers/app-providers.tsx"), /WebVitalsGate/);
    assert.match(read("src/components/shared/web-vitals-gate.tsx"), /NEXT_PUBLIC_WEB_VITALS/);
    assert.ok(existsSync(path.join(templateRoot, "src/app/api/health/route.ts")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/api/monitoring")));
    assert.match(read(".env.example"), /^NEXT_PUBLIC_WEB_VITALS=$/m);
    assert.match(read(".env.example"), /^NEXT_PUBLIC_WEB_VITALS_ENDPOINT=$/m);
    assert.match(read(".env.example"), /^OTEL_ENABLED=$/m);
    assert.match(read(".env.example"), /^SENTRY_DSN=$/m);
  });

  test("playground-only vitals intake lives in the overlay", () => {
    if (!hasOverlay) return;
    assert.ok(existsSync(path.join(overlayRoot, "src/app/api/monitoring/vitals/route.ts")));
  });

  test("focused monitoring tests and CI script are wired", () => {
    const rootPkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    assert.equal(
      rootPkg.scripts["test:monitoring"],
      'node --test "quality-fixtures/monitoring-*.test.mjs"',
    );
    const workflow = readFileSync(path.join(repoRoot, ".github/workflows/ci.yml"), "utf8");
    assert.match(workflow, /pnpm run test:monitoring/);
  });

  test("playground showcase exists only in the overlay", () => {
    assert.ok(!existsSync(path.join(templateRoot, "src/app/[locale]/showcase/monitoring")));
    if (hasOverlay) {
      assert.ok(
        existsSync(path.join(overlayRoot, "src/app/[locale]/showcase/monitoring/page.tsx")),
      );
    }
  });
});
