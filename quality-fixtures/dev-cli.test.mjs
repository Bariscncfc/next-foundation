import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  resolveBundledAssetRoots,
} from "../packages/generator-core/dist/index.js";
import { EXIT, parseDevCliArgs, runDevCli } from "../packages/next-foundation-cli/dist/index.js";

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

function scaffoldMinimal(parent, name = "app") {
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
  return targetRoot;
}

test("parseDevCliArgs help and version", () => {
  const help = parseDevCliArgs(["--help"]);
  assert.equal(help.kind, "help");
  assert.match(help.output, /Usage: next-foundation-cli/);

  const version = parseDevCliArgs(["--version"]);
  assert.equal(version.kind, "version");
  assert.match(version.output, /^\d+\.\d+\.\d+\n$/);
});

test("parseDevCliArgs add flags", () => {
  const parsed = parseDevCliArgs([
    "add",
    "auth",
    "query",
    "--yes",
    "--dry-run",
    "--skip-install",
    "--pm",
    "npm",
  ]);
  assert.equal(parsed.kind, "add");
  assert.deepEqual(parsed.flags.modules, ["auth", "query"]);
  assert.equal(parsed.flags.yes, true);
  assert.equal(parsed.flags.dryRun, true);
  assert.equal(parsed.flags.skipInstall, true);
  assert.equal(parsed.flags.packageManager, "npm");
});

test("generate and doctor are deferred with exit 2", async () => {
  const out = collectStream();
  const err = collectStream();
  const generate = await runDevCli(["generate", "feature", "users"], {
    stdout: out.stream,
    stderr: err.stream,
  });
  assert.equal(generate.exitCode, EXIT.VALIDATION);
  assert.match(err.text(), /P22/);

  const err2 = collectStream();
  const doctor = await runDevCli(["doctor"], { stdout: out.stream, stderr: err2.stream });
  assert.equal(doctor.exitCode, EXIT.VALIDATION);
  assert.match(err2.text(), /doctor/i);
});

test("list shows installed and available modules", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-list-"));
  try {
    const project = scaffoldMinimal(parent);
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(["list", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.match(out.text(), /Installed/);
    assert.match(out.text(), /Available/);
    assert.match(out.text(), /auth/);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("dry-run plans module add without writing", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-dry-"));
  try {
    const project = scaffoldMinimal(parent);
    const before = readFileSync(path.join(project, "next-foundation.json"), "utf8");
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(["add", "docker", "--dry-run", "--yes", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.match(out.text(), /Dry run complete/);
    assert.match(out.text(), /docker/);
    assert.equal(readFileSync(path.join(project, "next-foundation.json"), "utf8"), before);
    assert.ok(!existsSync(path.join(project, "Dockerfile")));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("add installs module and is idempotent on repeat", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-add-"));
  try {
    const project = scaffoldMinimal(parent);
    const out = collectStream();
    const err = collectStream();

    const first = await runDevCli(["add", "docker", "--yes", "--skip-install", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(first.exitCode, EXIT.SUCCESS, err.text());
    assert.ok(existsSync(path.join(project, "Dockerfile")));
    const foundation = JSON.parse(readFileSync(path.join(project, "next-foundation.json"), "utf8"));
    assert.ok(foundation.modules.includes("docker"));

    const out2 = collectStream();
    const err2 = collectStream();
    const second = await runDevCli(["add", "docker", "--yes", "--skip-install", "--cwd", project], {
      stdout: out2.stream,
      stderr: err2.stream,
    });
    assert.equal(second.exitCode, EXIT.SUCCESS, err2.text());
    assert.match(out2.text(), /No changes required|already installed/i);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("add multiple modules resolves transitive requires", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-multi-"));
  try {
    const project = scaffoldMinimal(parent);
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(["add", "rbac", "--yes", "--skip-install", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    const foundation = JSON.parse(readFileSync(path.join(project, "next-foundation.json"), "utf8"));
    assert.ok(foundation.modules.includes("rbac"));
    assert.ok(foundation.modules.includes("auth"));
    assert.match(out.text(), /transitive|auth|rbac/i);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("rejects Storybook/OpenAPI stubs", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-stub-"));
  try {
    const project = scaffoldMinimal(parent);
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(
      ["add", "storybook", "--yes", "--skip-install", "--cwd", project],
      { stdout: out.stream, stderr: err.stream },
    );
    assert.equal(result.exitCode, EXIT.VALIDATION, err.text());
    assert.match(err.text(), /storybook|unfinished|cannot be selected/i);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("user-modified managed file is not overwritten", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-mod-"));
  try {
    const project = scaffoldMinimal(parent);
    const providers = path.join(project, "src/providers/app-providers.tsx");
    writeFileSync(providers, `${readFileSync(providers, "utf8")}\n// user edit\n`, "utf8");

    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(["add", "query", "--yes", "--skip-install", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.FS_SAFETY, err.text());
    assert.match(err.text(), /user-modified|Refusing/i);
    assert.match(readFileSync(providers, "utf8"), /user edit/);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("unknown module fails before writes", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-unknown-"));
  try {
    const project = scaffoldMinimal(parent);
    const foundationPath = path.join(project, "next-foundation.json");
    const foundation = JSON.parse(readFileSync(foundationPath, "utf8"));
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(
      ["add", "does-not-exist", "--yes", "--skip-install", "--cwd", project],
      { stdout: out.stream, stderr: err.stream },
    );
    assert.equal(result.exitCode, EXIT.VALIDATION, err.text());
    assert.match(err.text(), /Unknown module/i);
    assert.deepEqual(JSON.parse(readFileSync(foundationPath, "utf8")).modules, foundation.modules);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("install failure rolls back through CLI", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-p21-rollback-"));
  try {
    const project = scaffoldMinimal(parent);
    const foundationBefore = readFileSync(path.join(project, "next-foundation.json"), "utf8");
    const out = collectStream();
    const err = collectStream();
    const result = await runDevCli(["add", "docker", "--yes", "--cwd", project], {
      stdout: out.stream,
      stderr: err.stream,
      install: async () => ({
        code: 1,
        signal: null,
        stdout: "",
        stderr: "simulated install failure",
      }),
    });
    assert.equal(result.exitCode, EXIT.EXTERNAL, err.text());
    assert.match(err.text(), /restored|failed/i);
    assert.ok(!existsSync(path.join(project, "Dockerfile")));
    assert.equal(
      readFileSync(path.join(project, "next-foundation.json"), "utf8"),
      foundationBefore,
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("packed next-foundation-cli tarball runs add outside monorepo", async () => {
  const { spawnSync } = await import("node:child_process");
  const packDir = mkdtempSync(path.join(tmpdir(), "nf-p21-pack-"));
  const installDir = mkdtempSync(path.join(tmpdir(), "nf-p21-install-"));
  const outside = mkdtempSync(path.join(tmpdir(), "nf-p21-outside-"));
  try {
    // Assets are gitignored and prepared by build. Skip lifecycle scripts so
    // parallel suites are not racing a mid-pack `bundle:assets` wipe/rebuild.
    assert.ok(
      existsSync(path.join(repoRoot, "packages/generator-core/assets/templates/base/package.json")),
      "run `pnpm --filter @next-foundation/generator-core run build` before packing",
    );
    // pnpm pack rewrites workspace:* to concrete versions; npm pack does not.
    for (const pkg of ["generator-core", "next-foundation-cli"]) {
      const pack = spawnSync("pnpm", ["pack", "--pack-destination", packDir, "--ignore-scripts"], {
        cwd: path.join(repoRoot, "packages", pkg),
        encoding: "utf8",
        shell: false,
      });
      assert.equal(pack.status, 0, pack.stderr || pack.stdout);
    }
    const tarballs = readdirSync(packDir).filter((name) => name.endsWith(".tgz"));
    const coreTar = tarballs.find((name) => name.includes("generator-core"));
    const cliTar = tarballs.find((name) => name.includes("next-foundation-cli"));
    assert.ok(coreTar && cliTar, `expected packed tarballs, got ${tarballs.join(", ")}`);

    const coreFile = `file:${path.join(packDir, coreTar)}`;
    writeFileSync(
      path.join(installDir, "package.json"),
      JSON.stringify({
        name: "nf-p21-pack-consumer",
        private: true,
        type: "module",
        dependencies: {
          "@next-foundation/generator-core": coreFile,
          "next-foundation-cli": `file:${path.join(packDir, cliTar)}`,
        },
        overrides: {
          "@next-foundation/generator-core": coreFile,
        },
      }),
    );
    const install = spawnSync("npm", ["install", "--ignore-scripts"], {
      cwd: installDir,
      encoding: "utf8",
      shell: false,
    });
    assert.equal(install.status, 0, install.stderr || install.stdout);

    const previous = process.cwd();
    try {
      process.chdir(outside);
      const coreRoot = path.join(installDir, "node_modules/@next-foundation/generator-core");
      const cliRoot = path.join(installDir, "node_modules/next-foundation-cli");
      const core = await import(pathToFileURL(path.join(coreRoot, "dist/index.js")).href);
      const cli = await import(pathToFileURL(path.join(cliRoot, "dist/index.js")).href);

      const project = path.join(outside, "from-pack");
      core.composeProject({
        targetRoot: project,
        baseRoot: core.resolveBundledAssetRoots().baseRoot,
        catalog: core.loadModuleCatalog(core.resolveBundledAssetRoots().modulesRoot),
        profiles: core.loadProfileCatalog(core.resolveBundledAssetRoots().profilesRoot),
        profile: "minimal",
        projectName: "from-pack",
        packageManager: "npm",
        foundationVersion: "0.0.0",
      });

      const out = collectStream();
      const err = collectStream();
      const result = await cli.runDevCli(
        ["add", "docker", "--yes", "--skip-install", "--cwd", project],
        { stdout: out.stream, stderr: err.stream },
      );
      assert.equal(result.exitCode, 0, err.text());
      assert.ok(existsSync(path.join(project, "Dockerfile")));
    } finally {
      process.chdir(previous);
    }
  } finally {
    rmSync(packDir, { recursive: true, force: true });
    rmSync(installDir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});
