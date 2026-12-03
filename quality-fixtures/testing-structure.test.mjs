// Structural checks for the P13 testing harness in templates/base.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateRoot =
  process.env.NEXT_FOUNDATION_API_TEMPLATE ?? path.join(repoRoot, "templates", "base");

function read(relativePath) {
  return readFileSync(path.join(templateRoot, relativePath), "utf8");
}

describe("testing infrastructure structure", () => {
  test("ships Vitest, Playwright, MSW, RTL, and coverage scripts without Storybook or playground deps", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.equal(typeof pkg.scripts.test, "string");
    assert.equal(typeof pkg.scripts["test:coverage"], "string");
    assert.equal(typeof pkg.scripts["test:e2e"], "string");
    assert.match(pkg.scripts.check, /\btest\b/);

    for (const dep of [
      "vitest",
      "@vitest/coverage-v8",
      "@testing-library/react",
      "@testing-library/user-event",
      "@testing-library/jest-dom",
      "msw",
      "@playwright/test",
      "jsdom",
      "@vitejs/plugin-react",
      "vite",
    ]) {
      assert.ok(pkg.devDependencies[dep], `missing ${dep}`);
    }

    assert.equal(pkg.dependencies?.["@storybook/react"], undefined);
    assert.equal(pkg.devDependencies?.["@storybook/react"], undefined);
    assert.doesNotMatch(JSON.stringify(pkg), /playground-overlay|@next-foundation\/playground/);
  });

  test("includes the reusable harness, representative specs, and Playwright journeys", () => {
    for (const relativePath of [
      "vitest.config.ts",
      "playwright.config.ts",
      "src/test/setup.ts",
      "src/test/render.tsx",
      "src/test/msw/server.ts",
      "src/test/msw/handlers.ts",
      "src/test/fixtures/session.ts",
      "src/providers/auth-provider.strict-mode.test.tsx",
      "src/lib/api/crud.integration.test.ts",
      "src/lib/query/query-caching.integration.test.tsx",
      "src/components/shared/forms/form-input.test.tsx",
      "src/components/shared/auth/auth-guard.test.tsx",
      "src/components/shared/auth/permission-guard.test.tsx",
      "e2e/locale-routing.spec.ts",
      "e2e/home.spec.ts",
    ]) {
      assert.ok(existsSync(path.join(templateRoot, relativePath)), relativePath);
    }
  });

  test("coverage reporting is enabled without hard percentage gates", () => {
    const config = read("vitest.config.ts");
    assert.match(config, /coverage:\s*\{/);
    assert.match(config, /provider:\s*["']v8["']/);
    assert.doesNotMatch(config, /thresholds\s*:/);
  });
});
