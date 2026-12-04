import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

import {
  assertCatalogReferences,
  loadModuleCatalog,
  ModuleResolutionError,
  parseModuleManifest,
  resolveModules,
  safeParseModuleManifest,
} from "../packages/generator-core/dist/index.js";

const root = path.resolve(import.meta.dirname, "..");

function stub(id, { requires = [], conflicts = [] } = {}) {
  return parseModuleManifest({
    id,
    version: "0.4.0",
    name: id,
    description: `${id} stub`,
    requires,
    conflicts,
    dependencies: {},
    devDependencies: {},
    compatibility: {
      foundationVersion: "^0.4.0",
      nextjs: "^16.0.0",
      node: ">=24.11.0",
    },
    files: [],
    configOperations: [],
    envVars: [],
    integrations: [],
    validation: {
      requiredFiles: [],
      requiredPackages: [],
      typecheck: false,
    },
  });
}

test("every shipped module.json validates and catalog references resolve", () => {
  const catalog = loadModuleCatalog(path.join(root, "modules"));
  assert.equal(catalog.manifests.size, 17);
  assertCatalogReferences(catalog);
  for (const [id, manifest] of catalog.manifests) {
    assert.equal(manifest.id, id);
    const parsed = safeParseModuleManifest(manifest);
    assert.equal(parsed.success, true, id);
  }
});

test("full module set resolves deterministically without cycles", () => {
  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const ids = [...manifests.keys()];
  const forward = resolveModules({ requested: ids, manifests });
  const reverse = resolveModules({ requested: [...ids].reverse(), manifests });
  assert.deepEqual(forward.installOrder, reverse.installOrder);
  assert.deepEqual(forward.selected, reverse.selected);
  assert.equal(forward.selected.length, 17);
  // storybook requires ui; openapi requires api; rbac requires auth
  assert.ok(forward.installOrder.indexOf("ui") < forward.installOrder.indexOf("storybook"));
  assert.ok(forward.installOrder.indexOf("api") < forward.installOrder.indexOf("openapi"));
  assert.ok(forward.installOrder.indexOf("auth") < forward.installOrder.indexOf("rbac"));
});

test("transitive requires expand and already-installed modules are skipped", () => {
  const manifests = new Map([
    ["ui", stub("ui")],
    ["theme", stub("theme", { requires: ["ui"] })],
    ["layouts", stub("layouts", { requires: ["ui"] })],
  ]);
  const resolved = resolveModules({
    requested: ["theme", "layouts"],
    manifests,
    alreadyInstalled: ["ui"],
  });
  assert.deepEqual(resolved.installOrder, ["layouts", "theme"]);
  assert.deepEqual(resolved.selected, ["ui", "layouts", "theme"]);
});

test("cycles and conflicts abort before install order is produced", () => {
  const cyclic = new Map([
    ["a", stub("a", { requires: ["b"] })],
    ["b", stub("b", { requires: ["a"] })],
  ]);
  assert.throws(
    () => resolveModules({ requested: ["a"], manifests: cyclic }),
    (error) =>
      error instanceof ModuleResolutionError &&
      error.code === "cycle" &&
      /a -> b -> a/.test(error.message),
  );

  const conflicting = new Map([
    ["left", stub("left", { conflicts: ["right"] })],
    ["right", stub("right")],
  ]);
  assert.throws(
    () => resolveModules({ requested: ["left", "right"], manifests: conflicting }),
    (error) => error instanceof ModuleResolutionError && error.code === "conflict",
  );
});

test("unknown modules and catalog version drift are rejected", () => {
  const manifests = new Map([["ui", stub("ui")]]);
  assert.throws(
    () => resolveModules({ requested: ["missing"], manifests }),
    (error) => error instanceof ModuleResolutionError && error.code === "unknown-module",
  );

  const invalid = safeParseModuleManifest({
    ...stub("ui"),
    dependencies: { zod: "^0.0.0" },
  });
  assert.equal(invalid.success, false);
});
