// Structural guarantees of the P12 performance setup in the template: lazy-loaded heavy widgets, a
// single locale-partitioned QueryProvider, server-only revalidation, no app-wide experimental
// caching, and the budget scripts wired into `check`.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const templateRoot = path.resolve(
  process.env.NEXT_FOUNDATION_API_TEMPLATE ?? path.join(repoRoot, "templates/base"),
);
const src = path.join(templateRoot, "src");
const read = (relative) => readFileSync(path.join(templateRoot, relative), "utf8");

function sourceFiles(dir = src) {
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

describe("performance structure", () => {
  test("the calendar is only reached through its lazy wrapper", () => {
    const direct = files.filter(
      ({ file, content }) =>
        /from "@\/components\/ui\/calendar"/.test(content) &&
        file !== path.join("src", "components", "ui", "calendar-lazy.tsx"),
    );
    assert.deepEqual(
      direct.map(({ file }) => file),
      [],
    );
    for (const file of [
      "src/components/shared/forms/form-date-picker.tsx",
      "src/components/shared/forms/form-date-range-picker.tsx",
      "src/components/shared/data-table/data-table-date-range-filter.tsx",
    ]) {
      assert.match(read(file), /from "@\/components\/ui\/calendar-lazy"/, file);
    }
    // The wrapper itself may only import the calendar's types statically.
    const wrapper = read("src/components/ui/calendar-lazy.tsx");
    assert.doesNotMatch(wrapper, /^import (?!type )[^;]*from "@\/components\/ui\/calendar";/m);
    assert.match(wrapper, /import\("@\/components\/ui\/calendar"\)/);
  });

  test("one QueryProvider at the root, partitioned by locale", () => {
    const users = files.filter(({ content }) => /<QueryProvider\b/.test(content));
    assert.deepEqual(
      users.map(({ file }) => file),
      [path.join("src", "app", "[locale]", "layout.tsx")],
    );
    assert.match(users[0].content, /<QueryProvider cachePartition=\{locale\}>/);
  });

  test("revalidation helpers are server-only", () => {
    for (const file of ["src/lib/cache/revalidate.server.ts", "src/i18n/cache.server.ts"]) {
      assert.match(read(file), /^import "server-only";/, file);
    }
    assert.doesNotMatch(read("src/lib/cache/policies.ts"), /from "next/);
    assert.doesNotMatch(read("src/lib/cache/tags.ts"), /from "next/);
  });

  test("no app-wide experimental caching and no network-dependent fonts", () => {
    const config = read("next.config.ts");
    for (const flag of ["cacheComponents", "experimental", "dynamicIO", "useCache", "ppr"]) {
      assert.doesNotMatch(config, new RegExp(`\\b${flag}\\b`), flag);
    }
    assert.deepEqual(
      files.filter(({ content }) => /next\/font\/google/.test(content)).map(({ file }) => file),
      [],
    );
  });

  test("budgets are checked as part of `check`", () => {
    const { scripts } = JSON.parse(read("package.json"));
    assert.equal(scripts.analyze, "next analyze");
    assert.equal(scripts["check:performance"], "node scripts/check-performance-budgets.mjs");
    assert.match(scripts.check, /npm run build && npm run check:performance/);
    assert.ok(existsSync(path.join(templateRoot, "scripts/check-performance-budgets.mjs")));
    const budgets = JSON.parse(read("performance-budgets.json"));
    for (const key of ["sharedJsGzipKiB", "totalCssGzipKiB", "defaultRoute", "staticRoutes"]) {
      assert.ok(key in budgets, key);
    }
  });
});
