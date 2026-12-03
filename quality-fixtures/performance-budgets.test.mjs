// The budget checker (templates/base/scripts/check-performance-budgets.mjs) against a synthetic
// `.next` directory: sizes, polyfill exclusion, budget failures, dynamic bailouts, stale budgets.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { gzipSync } from "node:zlib";

import { makeTempDir } from "./api-harness.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const templateRoot = path.resolve(
  process.env.NEXT_FOUNDATION_API_TEMPLATE ?? path.join(repoRoot, "templates/base"),
);
const checker = path.join(templateRoot, "scripts/check-performance-budgets.mjs");

// Random bytes do not compress, so gzip sizes are predictable (KiB, one decimal).
const chunks = {
  framework: randomBytes(100 * 1024),
  home: randomBytes(30 * 1024),
  dashboard: randomBytes(60 * 1024),
  polyfill: randomBytes(40 * 1024),
};
const kib = (buffer) => Math.round((gzipSync(buffer, { level: 9 }).length / 1024) * 10) / 10;

function createApp({ budgets, prerendered = { "/en": { srcRoute: "/[locale]" } } }) {
  const app = makeTempDir();
  const next = path.join(app, ".next");
  mkdirSync(path.join(next, "static/chunks"), { recursive: true });
  mkdirSync(path.join(next, "static/css"), { recursive: true });
  mkdirSync(path.join(next, "diagnostics"), { recursive: true });
  for (const [name, content] of Object.entries(chunks)) {
    writeFileSync(path.join(next, `static/chunks/${name}.js`), content);
  }
  writeFileSync(path.join(next, "static/css/app.css"), "body{margin:0}".repeat(10));
  writeFileSync(path.join(next, "BUILD_ID"), "test");
  writeFileSync(
    path.join(next, "build-manifest.json"),
    JSON.stringify({ polyfillFiles: ["static/chunks/polyfill.js"] }),
  );
  writeFileSync(
    path.join(next, "prerender-manifest.json"),
    JSON.stringify({ routes: prerendered }),
  );
  const chunk = (name) => `.next/static/chunks/${name}.js`;
  writeFileSync(
    path.join(next, "diagnostics/route-bundle-stats.json"),
    JSON.stringify([
      {
        route: "/[locale]",
        firstLoadChunkPaths: [chunk("polyfill"), chunk("framework"), chunk("home")],
      },
      {
        route: "/[locale]/dashboard",
        firstLoadChunkPaths: [chunk("polyfill"), chunk("framework"), chunk("dashboard")],
      },
    ]),
  );
  writeFileSync(path.join(app, "performance-budgets.json"), JSON.stringify(budgets));
  return app;
}

function run(app, ...args) {
  const result = spawnSync(process.execPath, [checker, "--dir", app, ...args], {
    encoding: "utf8",
  });
  return { ...result, output: result.stdout + result.stderr };
}

const generous = {
  sharedJsGzipKiB: 200,
  totalCssGzipKiB: 10,
  defaultRoute: { initialJsGzipKiB: 500 },
  staticRoutes: ["/[locale]"],
};

describe("performance budget checker", () => {
  test("measures initial JS per route without nomodule polyfills", () => {
    const result = run(createApp({ budgets: generous }), "--json");
    assert.equal(result.status, 0, result.output);
    const report = JSON.parse(result.stdout);
    assert.equal(report.sharedJsGzipKiB, kib(chunks.framework));
    const byRoute = Object.fromEntries(report.routes.map((r) => [r.route, r]));
    assert.equal(byRoute["/[locale]"].chunks, 2);
    assert.ok(
      Math.abs(byRoute["/[locale]"].initialJsGzipKiB - kib(chunks.framework) - kib(chunks.home)) <=
        0.1,
    );
    assert.deepEqual(report.staticRoutes, [{ route: "/[locale]", static: true }]);
  });

  test("passes within budget and fails over budget", () => {
    assert.equal(run(createApp({ budgets: generous })).status, 0);
    const tight = { ...generous, routes: { "/[locale]/dashboard": { initialJsGzipKiB: 120 } } };
    const result = run(createApp({ budgets: tight }));
    assert.equal(result.status, 1);
    assert.match(
      result.output,
      /\/\[locale\]\/dashboard initial JS: [\d.]+ KiB exceeds the budget of 120 KiB/,
    );
    assert.equal(run(createApp({ budgets: tight }), "--report").status, 0, "--report never fails");
  });

  test("a route that stops being prerendered fails", () => {
    const result = run(createApp({ budgets: generous, prerendered: {} }));
    assert.equal(result.status, 1);
    assert.match(result.output, /\/\[locale\] is no longer statically prerendered/);
  });

  test("a budget for a route that does not exist fails", () => {
    const stale = { ...generous, routes: { "/[locale]/removed": { initialJsGzipKiB: 100 } } };
    const result = run(createApp({ budgets: stale }));
    assert.equal(result.status, 1);
    assert.match(result.output, /\/\[locale\]\/removed has a budget but is not a page/);
  });

  test("a missing build is reported instead of passing", () => {
    const result = run(makeTempDir());
    assert.equal(result.status, 1);
    assert.match(result.output, /No production build/);
  });
});
