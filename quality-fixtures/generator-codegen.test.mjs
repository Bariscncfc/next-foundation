import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  applyGenerate,
  applyModuleAdd,
  CodegenError,
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  planGenerate,
  resolveBundledAssetRoots,
  toKebabCase,
} from "../packages/generator-core/dist/index.js";

function scaffold(parent, { profile = "minimal", name = "app" } = {}) {
  const roots = resolveBundledAssetRoots();
  const catalog = loadModuleCatalog(roots.modulesRoot);
  const targetRoot = path.join(parent, name);
  composeProject({
    targetRoot,
    baseRoot: roots.baseRoot,
    catalog,
    profiles: loadProfileCatalog(roots.profilesRoot),
    profile,
    projectName: name,
    packageManager: "pnpm",
    foundationVersion: "0.0.0",
  });
  return { targetRoot, catalog };
}

async function withModules(targetRoot, catalog, modules) {
  if (modules.length === 0) return;
  await applyModuleAdd({
    projectRoot: targetRoot,
    catalog,
    requested: modules,
    foundationVersion: "0.0.0",
    packageManager: "pnpm",
    skipInstall: true,
  });
}

function modulesOf(targetRoot) {
  return JSON.parse(readFileSync(path.join(targetRoot, "next-foundation.json"), "utf8")).modules;
}

test("naming normalizes PascalCase feature names to kebab-case", () => {
  assert.equal(toKebabCase("UserGroups"), "user-groups");
  assert.equal(toKebabCase("users"), "users");
});

test("planGenerate feature adapts to api/query/testing modules", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-feature-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    await withModules(targetRoot, catalog, ["query", "testing"]);
    const plan = planGenerate({
      projectRoot: targetRoot,
      schematic: "feature",
      name: "Orders",
      modules: modulesOf(targetRoot),
    });
    const paths = plan.files.map((f) => f.path);
    assert.ok(paths.includes("src/features/orders/index.ts"));
    assert.ok(paths.includes("src/features/orders/api/orders.api.ts"));
    assert.ok(paths.includes("src/features/orders/api/orders.queries.ts"));
    assert.ok(paths.includes("src/features/orders/components/orders-panel.test.tsx"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("dry-run does not write files", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-dry-"));
  try {
    const { targetRoot } = scaffold(parent);
    const result = applyGenerate({
      projectRoot: targetRoot,
      schematic: "component",
      name: "ProductCard",
      modules: modulesOf(targetRoot),
      dryRun: true,
    });
    assert.equal(result.applied, false);
    assert.equal(result.written.length, 0);
    assert.ok(!existsSync(path.join(targetRoot, "src/components/shared/product-card.tsx")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("collision refuses overwrite", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-collide-"));
  try {
    const { targetRoot } = scaffold(parent);
    applyGenerate({
      projectRoot: targetRoot,
      schematic: "hook",
      name: "useToggle",
      modules: modulesOf(targetRoot),
    });
    assert.throws(
      () =>
        applyGenerate({
          projectRoot: targetRoot,
          schematic: "hook",
          name: "useToggle",
          modules: modulesOf(targetRoot),
        }),
      (error) => error instanceof CodegenError && error.code === "collision",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("store requires zustand module", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-store-"));
  try {
    const { targetRoot } = scaffold(parent);
    assert.throws(
      () =>
        planGenerate({
          projectRoot: targetRoot,
          schematic: "store",
          name: "sidebar",
          modules: modulesOf(targetRoot),
        }),
      (error) => error instanceof CodegenError && error.code === "missing-module",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("query requires query module and --feature", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-query-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    applyGenerate({
      projectRoot: targetRoot,
      schematic: "feature",
      name: "catalog",
      modules: modulesOf(targetRoot),
    });
    assert.throws(
      () =>
        planGenerate({
          projectRoot: targetRoot,
          schematic: "query",
          name: "items",
          modules: modulesOf(targetRoot),
          feature: "catalog",
        }),
      (error) => error instanceof CodegenError && error.code === "missing-module",
    );

    await withModules(targetRoot, catalog, ["query"]);
    const plan = planGenerate({
      projectRoot: targetRoot,
      schematic: "query",
      name: "items",
      modules: modulesOf(targetRoot),
      feature: "catalog",
    });
    assert.ok(plan.files.some((f) => f.path.includes("src/features/catalog/api/items.queries.ts")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("path traversal in names is rejected", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-trav-"));
  try {
    const { targetRoot } = scaffold(parent);
    assert.throws(
      () =>
        planGenerate({
          projectRoot: targetRoot,
          schematic: "component",
          name: "../evil",
          modules: modulesOf(targetRoot),
        }),
      (error) => error instanceof CodegenError && error.code === "validation",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("invalid hook name fails validation", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-hook-"));
  try {
    const { targetRoot } = scaffold(parent);
    assert.throws(
      () =>
        planGenerate({
          projectRoot: targetRoot,
          schematic: "hook",
          name: "123bad",
          modules: modulesOf(targetRoot),
        }),
      (error) => error instanceof CodegenError && error.code === "validation",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("page respects i18n layout", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-page-"));
  try {
    const { targetRoot, catalog } = scaffold(parent, { profile: "public-web" });
    await withModules(targetRoot, catalog, []);
    const modules = modulesOf(targetRoot);
    const plan = planGenerate({
      projectRoot: targetRoot,
      schematic: "page",
      name: "about",
      modules,
    });
    if (modules.includes("i18n")) {
      assert.ok(plan.files.some((f) => f.path === "src/app/[locale]/about/page.tsx"));
    } else {
      assert.ok(plan.files.some((f) => f.path === "src/app/about/page.tsx"));
    }
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("applyGenerate writes feature files", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-write-"));
  try {
    const { targetRoot } = scaffold(parent);
    const result = applyGenerate({
      projectRoot: targetRoot,
      schematic: "feature",
      name: "billing",
      modules: modulesOf(targetRoot),
    });
    assert.equal(result.applied, true);
    assert.ok(existsSync(path.join(targetRoot, "src/features/billing/index.ts")));
    assert.match(
      readFileSync(
        path.join(targetRoot, "src/features/billing/components/billing-panel.tsx"),
        "utf8",
      ),
      /BillingPanel/,
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("missing feature for colocated component fails", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-codegen-missing-feat-"));
  try {
    const { targetRoot } = scaffold(parent);
    assert.throws(
      () =>
        planGenerate({
          projectRoot: targetRoot,
          schematic: "component",
          name: "Row",
          modules: modulesOf(targetRoot),
          feature: "does-not-exist",
        }),
      (error) => error instanceof CodegenError && error.code === "missing-feature",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
