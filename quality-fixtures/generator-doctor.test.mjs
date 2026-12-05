import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  composeProject,
  listEnvExampleKeys,
  loadModuleCatalog,
  loadProfileCatalog,
  loadProjectManifest,
  resolveBundledAssetRoots,
  runDoctor,
} from "../packages/generator-core/dist/index.js";

function scaffold(parent, name = "app") {
  const roots = resolveBundledAssetRoots();
  const targetRoot = path.join(parent, name);
  composeProject({
    targetRoot,
    baseRoot: roots.baseRoot,
    catalog: loadModuleCatalog(roots.modulesRoot),
    profiles: loadProfileCatalog(roots.profilesRoot),
    profile: "minimal",
    projectName: name,
    packageManager: "pnpm",
    foundationVersion: "0.0.0",
  });
  return {
    targetRoot,
    catalog: loadModuleCatalog(roots.modulesRoot),
  };
}

test("listEnvExampleKeys ignores values and comments", () => {
  const keys = listEnvExampleKeys(`
# comment
API_BASE_URL=https://secret.example
NEXT_PUBLIC_APP_URL=http://localhost:3000

EMPTY=
`);
  assert.deepEqual(keys, ["API_BASE_URL", "EMPTY", "NEXT_PUBLIC_APP_URL"]);
});

test("doctor reports healthy minimal project", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-doctor-ok-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const report = runDoctor({
      projectRoot: targetRoot,
      manifest: loadProjectManifest(targetRoot),
      catalog,
      cliVersion: "0.0.0",
      nodeVersion: "v24.11.0",
    });
    assert.equal(report.ok, true);
    assert.equal(report.errorCount, 0);
    assert.ok(report.diagnostics.some((d) => d.id === "tsconfig.strict"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("doctor flags missing required module file", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-doctor-missing-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const foundationPath = path.join(targetRoot, "next-foundation.json");
    const foundation = JSON.parse(readFileSync(foundationPath, "utf8"));
    foundation.modules = ["api"];
    writeFileSync(foundationPath, `${JSON.stringify(foundation, null, 2)}\n`, "utf8");

    const report = runDoctor({
      projectRoot: targetRoot,
      manifest: loadProjectManifest(targetRoot),
      catalog,
      cliVersion: "0.0.0",
      nodeVersion: "v24.11.0",
    });
    assert.equal(report.ok, false);
    assert.ok(
      report.diagnostics.some((d) => d.severity === "error" && d.id.includes("module.api")),
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("doctor flags disabled TypeScript strict", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-doctor-strict-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const tsconfigPath = path.join(targetRoot, "tsconfig.json");
    const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
    tsconfig.compilerOptions.strict = false;
    writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`, "utf8");

    const report = runDoctor({
      projectRoot: targetRoot,
      manifest: loadProjectManifest(targetRoot),
      catalog,
      cliVersion: "0.0.0",
      nodeVersion: "v24.11.0",
    });
    assert.equal(report.ok, false);
    assert.ok(report.diagnostics.some((d) => d.id === "tsconfig.strict" && d.severity === "error"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("doctor flags old Node runtime", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-doctor-node-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const report = runDoctor({
      projectRoot: targetRoot,
      manifest: loadProjectManifest(targetRoot),
      catalog,
      cliVersion: "0.0.0",
      nodeVersion: "v20.10.0",
    });
    assert.equal(report.ok, false);
    assert.ok(report.diagnostics.some((d) => d.id === "runtime.node" && d.severity === "error"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("doctor detects cross-feature imports", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-doctor-cross-"));
  try {
    const { targetRoot, catalog } = scaffold(parent);
    const users = path.join(targetRoot, "src/features/users");
    const orders = path.join(targetRoot, "src/features/orders");
    mkdirSync(users, { recursive: true });
    mkdirSync(orders, { recursive: true });
    writeFileSync(path.join(users, "index.ts"), `export const users = true;\n`, "utf8");
    writeFileSync(
      path.join(orders, "index.ts"),
      `import { users } from "@/features/users";\nexport const orders = users;\n`,
      "utf8",
    );

    const report = runDoctor({
      projectRoot: targetRoot,
      manifest: loadProjectManifest(targetRoot),
      catalog,
      cliVersion: "0.0.0",
      nodeVersion: "v24.11.0",
    });
    assert.equal(report.ok, false);
    assert.ok(
      report.diagnostics.some(
        (d) => d.id === "architecture.cross-feature" && d.severity === "error",
      ),
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
