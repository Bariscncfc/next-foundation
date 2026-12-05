import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  EXIT,
  generateProject,
  resolveAssetRoots,
  runCreateCli,
} from "../packages/create-next-foundation/dist/index.js";
import {
  getPackageManagerAdapter,
  resolveBundledAssetRoots,
  resolvePackageManagerSpawn,
} from "../packages/generator-core/dist/index.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function collectStream() {
  const stream = new PassThrough();
  let text = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    text += chunk;
  });
  return { stream, text: () => text };
}

function makeRequest(overrides = {}) {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p20-"));
  const {
    projectName: projectNameOverride,
    targetDirectory: targetDirectoryOverride,
    assets: assetsOverride,
    ...rest
  } = overrides;
  const projectName = projectNameOverride ?? "demo-app";
  const targetDirectory = targetDirectoryOverride ?? path.join(parent, projectName);
  const assets = assetsOverride ?? resolveAssetRoots();
  return {
    parent,
    request: {
      profile: "minimal",
      features: [],
      packageManager: "pnpm",
      skipInstall: true,
      skipGit: true,
      dryRun: false,
      initGit: false,
      verbose: false,
      resolution: {
        profileId: "minimal",
        profileModules: [],
        requested: [],
        selected: [],
        installOrder: [],
        toInstall: [],
      },
      ...rest,
      projectName,
      targetDirectory,
      assets,
    },
  };
}

test("bundled assets resolve independent of cwd", () => {
  const previous = process.cwd();
  const outside = mkdtempSync(path.join(tmpdir(), "nf-cwd-"));
  try {
    process.chdir(outside);
    const roots = resolveBundledAssetRoots();
    assert.ok(existsSync(path.join(roots.baseRoot, "package.json")));
    assert.ok(existsSync(path.join(roots.modulesRoot, "ui", "module.json")));
    assert.ok(existsSync(path.join(roots.profilesRoot, "minimal.json")));
    assert.equal(path.basename(roots.packageRoot), "generator-core");
  } finally {
    process.chdir(previous);
    rmSync(outside, { recursive: true, force: true });
  }
});

test("generateProject writes standalone project with next-foundation.json", async () => {
  const { parent, request } = makeRequest({ projectName: "standalone-app" });
  request.projectName = "standalone-app";
  request.targetDirectory = path.join(parent, "standalone-app");
  try {
    const result = await generateProject(request);
    assert.equal(result.installed, false);
    assert.ok(existsSync(path.join(request.targetDirectory, "package.json")));
    assert.ok(existsSync(path.join(request.targetDirectory, ".gitignore")));
    assert.ok(existsSync(path.join(request.targetDirectory, "next-foundation.json")));

    const pkg = JSON.parse(
      readFileSync(path.join(request.targetDirectory, "package.json"), "utf8"),
    );
    assert.equal(pkg.name, "standalone-app");
    assert.equal(pkg.dependencies?.["@next-foundation/generator-core"], undefined);
    assert.equal(pkg.dependencies?.["create-next-foundation"], undefined);

    const foundation = JSON.parse(
      readFileSync(path.join(request.targetDirectory, "next-foundation.json"), "utf8"),
    );
    assert.equal(foundation.profile, "minimal");
    assert.equal(foundation.packageManager, "pnpm");
    assert.ok(Array.isArray(foundation.modules));
    assert.ok(Array.isArray(foundation.files));
    assert.ok(foundation.files.length > 0);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("generateProject supports paths containing spaces", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf space "));
  const targetDirectory = path.join(parent, "my app");
  const { request } = makeRequest({
    projectName: "my-app",
    targetDirectory,
    skipInstall: true,
    skipGit: true,
    initGit: false,
  });
  try {
    await generateProject(request);
    assert.ok(existsSync(path.join(targetDirectory, "package.json")));
    assert.ok(existsSync(path.join(targetDirectory, "next-foundation.json")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("install failure preserves generated files and returns exit 4", async () => {
  const { parent, request } = makeRequest({
    projectName: "keep-files",
    skipInstall: false,
    packageManager: "pnpm",
  });
  request.targetDirectory = path.join(parent, "keep-files");
  request.projectName = "keep-files";
  try {
    await assert.rejects(
      () =>
        generateProject(request, {
          install: async () => ({
            code: 1,
            signal: null,
            stdout: "",
            stderr: "simulated install failure",
          }),
        }),
      (error) => {
        assert.equal(error.exitCode, EXIT.EXTERNAL);
        assert.match(error.message, /preserved/i);
        assert.match(error.message, /pnpm install/);
        return true;
      },
    );
    assert.ok(existsSync(path.join(request.targetDirectory, "package.json")));
    assert.ok(existsSync(path.join(request.targetDirectory, "next-foundation.json")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("runCreateCli end-to-end with --skip-install --skip-git", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-e2e-"));
  const target = path.join(parent, "e2e-app");
  const out = collectStream();
  const err = collectStream();
  try {
    const result = await runCreateCli(
      [target, "--template", "minimal", "--pm", "npm", "--yes", "--skip-install", "--skip-git"],
      { stdout: out.stream, stderr: err.stream },
    );
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.ok(existsSync(path.join(target, "src")));
    assert.ok(existsSync(path.join(target, "next-foundation.json")));
    assert.match(out.text(), /Success!/);
    assert.match(out.text(), /npm install/);
    assert.equal(existsSync(path.join(target, ".git")), false);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("runCreateCli initializes git when requested", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-git-"));
  const target = path.join(parent, "git-app");
  const out = collectStream();
  const err = collectStream();
  try {
    const result = await runCreateCli(
      [target, "--template", "minimal", "--yes", "--skip-install"],
      { stdout: out.stream, stderr: err.stream },
    );
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.ok(existsSync(path.join(target, ".git")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("package manager adapters never use shell strings", () => {
  for (const manager of ["pnpm", "npm", "yarn", "bun"]) {
    const adapter = getPackageManagerAdapter(manager);
    const args = adapter.installArgs();
    assert.ok(Array.isArray(args));
    assert.ok(args.every((part) => typeof part === "string"));
    assert.ok(!args.some((part) => part.includes(";") || part.includes("|")));
  }
});

test("package manager Windows spawn uses cmd.exe /d /s /c (CVE-2024-27980)", () => {
  const win = resolvePackageManagerSpawn("npm", ["install"], "win32");
  assert.match(win.command, /cmd\.exe$/i);
  assert.deepEqual(win.args, ["/d", "/s", "/c", "npm", "install"]);
  const unix = resolvePackageManagerSpawn("pnpm", ["install"], "linux");
  assert.equal(unix.command, "pnpm");
  assert.deepEqual(unix.args, ["install"]);
});

test("packed generator-core tarball includes assets and runs outside monorepo", async () => {
  const { spawnSync } = await import("node:child_process");

  // Assets are gitignored and prepared by build; packing must not run prepack/bundle
  // while parallel quality-fixture suites read packages/generator-core/assets.
  assert.ok(
    existsSync(path.join(repoRoot, "packages/generator-core/assets/templates/base/package.json")),
    "run `pnpm --filter @next-foundation/generator-core run build` before packing",
  );

  const packDir = mkdtempSync(path.join(tmpdir(), "nf-pack-"));
  const installDir = mkdtempSync(path.join(tmpdir(), "nf-install-"));
  const outsideCwd = mkdtempSync(path.join(tmpdir(), "nf-outside-"));
  try {
    const pack = spawnSync("npm", ["pack", "--pack-destination", packDir, "--ignore-scripts"], {
      cwd: path.join(repoRoot, "packages/generator-core"),
      encoding: "utf8",
      shell: false,
    });
    assert.equal(pack.status, 0, pack.stderr);
    const tarball = readdirSync(packDir).find((name) => name.endsWith(".tgz"));
    assert.ok(tarball, "expected npm pack tarball");

    writeFileSync(
      path.join(installDir, "package.json"),
      JSON.stringify({
        name: "nf-pack-consumer",
        private: true,
        type: "module",
        dependencies: {
          "@next-foundation/generator-core": `file:${path.join(packDir, tarball)}`,
        },
      }),
    );
    const install = spawnSync("npm", ["install", "--ignore-scripts"], {
      cwd: installDir,
      encoding: "utf8",
      shell: false,
    });
    assert.equal(install.status, 0, install.stderr || install.stdout);

    const packageRoot = path.join(installDir, "node_modules/@next-foundation/generator-core");
    assert.ok(existsSync(path.join(packageRoot, "assets/templates/base/package.json")));
    assert.ok(existsSync(path.join(packageRoot, "assets/templates/base/_gitignore")));
    assert.ok(existsSync(path.join(packageRoot, "assets/modules/ui/module.json")));

    const previous = process.cwd();
    try {
      process.chdir(outsideCwd);
      const mod = await import(pathToFileURL(path.join(packageRoot, "dist/index.js")).href);
      const roots = mod.resolveBundledAssetRoots();
      assert.ok(existsSync(path.join(roots.baseRoot, "package.json")));

      const target = path.join(outsideCwd, "from-pack-app");
      const composition = mod.composeProject({
        targetRoot: target,
        baseRoot: roots.baseRoot,
        catalog: mod.loadModuleCatalog(roots.modulesRoot),
        profiles: mod.loadProfileCatalog(roots.profilesRoot),
        profile: "minimal",
        projectName: "from-pack-app",
        packageManager: "npm",
      });
      assert.ok(composition.stagedFiles.includes("next-foundation.json"));
      assert.ok(existsSync(path.join(target, ".gitignore")));
      assert.equal(
        JSON.parse(readFileSync(path.join(target, "package.json"), "utf8")).name,
        "from-pack-app",
      );
    } finally {
      process.chdir(previous);
    }
  } finally {
    rmSync(packDir, { recursive: true, force: true });
    rmSync(installDir, { recursive: true, force: true });
    rmSync(outsideCwd, { recursive: true, force: true });
  }
});
