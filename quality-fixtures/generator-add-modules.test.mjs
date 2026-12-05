import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  applyModuleAdd,
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  loadProjectManifest,
  ModuleAddError,
  planModuleAdd,
  resolveBundledAssetRoots,
} from "../packages/generator-core/dist/index.js";

function scaffold(parent, { profile = "minimal", name = "app" } = {}) {
  const roots = resolveBundledAssetRoots();
  const targetRoot = path.join(parent, name);
  composeProject({
    targetRoot,
    baseRoot: roots.baseRoot,
    catalog: loadModuleCatalog(roots.modulesRoot),
    profiles: loadProfileCatalog(roots.profilesRoot),
    profile,
    projectName: name,
    packageManager: "pnpm",
    foundationVersion: "0.0.0",
  });
  return {
    targetRoot,
    catalog: loadModuleCatalog(roots.modulesRoot),
  };
}

test("incremental add docker then idempotent re-add", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-docker-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const added = await applyModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["docker"],
      foundationVersion: "0.0.0",
      packageManager: "pnpm",
      skipInstall: true,
    });
    assert.equal(added.applied, true);
    assert.ok(existsSync(path.join(targetRoot, "Dockerfile")));
    assert.ok(loadProjectManifest(targetRoot).data.modules.includes("docker"));

    const again = await applyModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["docker"],
      foundationVersion: "0.0.0",
      packageManager: "pnpm",
      skipInstall: true,
    });
    assert.equal(again.plan.idempotent, true);
    assert.equal(again.applied, false);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("dry-run plan reports files and writes nothing", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-plan-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const before = readFileSync(path.join(targetRoot, "next-foundation.json"), "utf8");
    const plan = planModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["zustand"],
      foundationVersion: "0.0.0",
    });
    assert.ok(plan.modulesToAdd.includes("zustand"));
    assert.ok(plan.changes.some((change) => change.kind === "create"));
    assert.equal(readFileSync(path.join(targetRoot, "next-foundation.json"), "utf8"), before);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("user-modified managed file yields fs-safety conflict", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-mod-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const providers = path.join(targetRoot, "src/providers/app-providers.tsx");
    writeFileSync(providers, `${readFileSync(providers, "utf8")}\n// edited\n`, "utf8");
    const plan = planModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["query"],
      foundationVersion: "0.0.0",
    });
    assert.ok(plan.conflicts.some((conflict) => conflict.reason === "user-modified"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("unsupported combination after auth blocks testing without query", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-combo-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    await applyModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["auth"],
      foundationVersion: "0.0.0",
      packageManager: "pnpm",
      skipInstall: true,
    });
    assert.throws(
      () =>
        planModuleAdd({
          projectRoot: targetRoot,
          catalog,
          requested: ["testing"],
          foundationVersion: "0.0.0",
        }),
      (error) => error instanceof ModuleAddError && error.code === "validation",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("install failure rolls back file changes", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-rb-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const beforeFoundation = readFileSync(path.join(targetRoot, "next-foundation.json"), "utf8");
    await assert.rejects(
      () =>
        applyModuleAdd({
          projectRoot: targetRoot,
          catalog,
          requested: ["docker"],
          foundationVersion: "0.0.0",
          packageManager: "pnpm",
          skipInstall: false,
          install: async () => ({
            code: 1,
            signal: null,
            stdout: "",
            stderr: "boom",
          }),
        }),
      (error) => error instanceof ModuleAddError && error.code === "external",
    );
    assert.ok(!existsSync(path.join(targetRoot, "Dockerfile")));
    assert.equal(
      readFileSync(path.join(targetRoot, "next-foundation.json"), "utf8"),
      beforeFoundation,
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("rejects unfinished stubs", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-stub-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    assert.throws(
      () =>
        planModuleAdd({
          projectRoot: targetRoot,
          catalog,
          requested: ["openapi"],
          foundationVersion: "0.0.0",
        }),
      (error) => error instanceof ModuleAddError && /openapi|unfinished/i.test(error.message),
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("adds transitive dependencies for rbac", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-add-rbac-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const result = await applyModuleAdd({
      projectRoot: targetRoot,
      catalog,
      requested: ["rbac"],
      foundationVersion: "0.0.0",
      packageManager: "pnpm",
      skipInstall: true,
    });
    assert.ok(result.plan.modulesToAdd.includes("auth"));
    assert.ok(result.plan.modulesToAdd.includes("api"));
    assert.ok(result.plan.transitiveAdds.includes("auth"));
    const modules = loadProjectManifest(targetRoot).data.modules;
    assert.ok(modules.includes("rbac"));
    assert.ok(modules.includes("auth"));
    assert.ok(modules.includes("api"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
