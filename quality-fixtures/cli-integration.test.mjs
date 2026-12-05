/**
 * P23 packed-CLI integration contracts (offline / security / packaging).
 * Heavy install+build+runtime matrices live in scripts/validate-cli-integration.mjs.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import {
  assertNoWorkspaceLeak,
  cleanupTemp,
  commandExists,
  ensureUnixExecutable,
  installPackedClis,
  isExecutableBitSet,
  listTarballContents,
  makeTemp,
  packCliPackages,
  readShebang,
  repoRoot,
  resolvePmSpawn,
  runNodeBin,
  toFileDependency,
} from "../scripts/cli-integration/lib.mjs";

test("commandExists finds node and rejects missing binaries", () => {
  assert.equal(commandExists("node"), true);
  assert.equal(commandExists("definitely-not-a-real-nf-binary-9f3a2"), false);
});

test("Windows PM spawn uses cmd.exe /d /s /c; file: deps avoid percent-encoding", () => {
  const win = resolvePmSpawn("pnpm", ["pack", "--ignore-scripts"], "win32");
  assert.match(win.command, /cmd\.exe$/i);
  assert.deepEqual(win.args.slice(0, 4), ["/d", "/s", "/c", "pnpm"]);
  assert.deepEqual(win.args.slice(4), ["pack", "--ignore-scripts"]);

  const unix = resolvePmSpawn("npm", ["install"], "linux");
  assert.equal(unix.command, "npm");
  assert.deepEqual(unix.args, ["install"]);

  const sample = path.join(repoRoot, "packages/generator-core/package.json");
  const dep = toFileDependency(sample);
  assert.ok(dep.startsWith("file:"), `expected file: URL, got ${dep}`);
  assert.ok(!dep.includes("\\"), `file: deps must not use backslashes: ${dep}`);
  assert.ok(!dep.includes("%"), `npm mishandles percent-encoded file: paths: ${dep}`);

  // GitHub Actions Windows temp roots often use 8.3 names (`C:\Users\RUNNER~1\…`).
  // pathToFileURL().href percent-encodes `~` as %7E; npm then ENOENTs the literal %7E path.
  const shortTemp =
    process.platform === "win32"
      ? "C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\nf-core-0.0.0.tgz"
      : "/Users/RUNNER~1/AppData/Local/Temp/nf-core-0.0.0.tgz";
  const shortDep = toFileDependency(shortTemp);
  assert.ok(shortDep.includes("RUNNER~1"), `expected literal ~ in file: dep, got ${shortDep}`);
  assert.ok(!shortDep.includes("%7E"), `must not percent-encode ~: ${shortDep}`);
  assert.ok(!shortDep.includes("\\"), `file: deps must not use backslashes: ${shortDep}`);
});

test("packed CLI tarballs: contents, shebang, executable bits, workspace independence", async () => {
  const packDir = makeTemp("nf-p23-pack-");
  const installDir = makeTemp("nf-p23-install-");
  const workDir = makeTemp("nf-p23-work-");
  try {
    const tarballs = packCliPackages(packDir);
    const coreListing = listTarballContents(tarballs.core);
    assert.ok(
      coreListing.some((entry) => entry.includes("assets/templates/base/package.json")),
      "core tarball must include bundled base template",
    );
    assert.ok(
      coreListing.some((entry) => entry.includes("assets/templates/base/_gitignore")),
      "core tarball must include renamed gitignore",
    );
    assert.ok(
      !coreListing.some((entry) => /^package\/src\//.test(entry)),
      "generator-core must not ship TypeScript sources",
    );
    assert.ok(
      !listTarballContents(tarballs.create).some((entry) => entry.includes("package/src/")),
      "create-next-foundation must not ship src/",
    );
    assert.ok(
      !listTarballContents(tarballs.dev).some((entry) => entry.includes("package/src/")),
      "next-foundation-cli must not ship src/",
    );

    const bins = installPackedClis(installDir, tarballs);
    ensureUnixExecutable(bins.createBin);
    ensureUnixExecutable(bins.devBin);
    assert.equal(readShebang(bins.createBin), "#!/usr/bin/env node");
    assert.equal(readShebang(bins.devBin), "#!/usr/bin/env node");
    assert.equal(isExecutableBitSet(bins.createBin), true);
    assert.equal(isExecutableBitSet(bins.devBin), true);

    const previous = process.cwd();
    process.chdir(workDir);
    try {
      const project = path.join(workDir, "from-pack");
      const create = runNodeBin(
        bins.createBin,
        [
          project,
          "--template",
          "minimal",
          "--features",
          "docker",
          "--pm",
          "npm",
          "--yes",
          "--skip-install",
          "--skip-git",
        ],
        { cwd: workDir },
      );
      assert.equal(create.status, 0, create.stderr || create.stdout);
      assert.ok(existsSync(path.join(project, "next-foundation.json")));
      assert.ok(existsSync(path.join(project, "Dockerfile")));
      assertNoWorkspaceLeak(project);

      const generate = runNodeBin(
        bins.devBin,
        ["generate", "service", "billing", "--cwd", project],
        { cwd: workDir },
      );
      assert.equal(generate.status, 0, generate.stderr || generate.stdout);
      assert.ok(existsSync(path.join(project, "src/services/billing.service.ts")));

      const doctor = runNodeBin(bins.devBin, ["doctor", "--json", "--cwd", project], {
        cwd: workDir,
      });
      assert.equal(doctor.status, 0, doctor.stderr || doctor.stdout);
      assert.equal(JSON.parse(doctor.stdout).ok, true);

      const traversal = runNodeBin(
        bins.devBin,
        ["generate", "page", "../../etc/passwd", "--cwd", project],
        { cwd: workDir },
      );
      assert.equal(traversal.status, 2, traversal.stderr || traversal.stdout);

      const addMissing = runNodeBin(bins.devBin, ["add", "--cwd", project], {
        cwd: workDir,
        env: { CI: "true" },
      });
      assert.equal(addMissing.status, 2);
      assert.match(addMissing.stderr + addMissing.stdout, /module|Pass one or more/i);
    } finally {
      process.chdir(previous);
    }
  } finally {
    cleanupTemp(packDir);
    cleanupTemp(installDir);
    cleanupTemp(workDir);
  }
});

test("create cancellation via AbortSignal returns exit 130 and preserves files", async () => {
  const { generateProject, EXIT, resolveAssetRoots } = await import(
    pathToFileURL(path.join(repoRoot, "packages/create-next-foundation/dist/index.js")).href
  );

  const parent = mkdtempSync(path.join(tmpdir(), "nf-p23-cancel-"));
  const targetDirectory = path.join(parent, "cancel-app");
  try {
    const controller = new AbortController();
    await assert.rejects(
      () =>
        generateProject(
          {
            projectName: "cancel-app",
            targetDirectory,
            profile: "minimal",
            features: [],
            packageManager: "pnpm",
            skipInstall: false,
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
            assets: resolveAssetRoots(),
          },
          {
            signal: controller.signal,
            install: async ({ signal }) => {
              assert.ok(existsSync(path.join(targetDirectory, "package.json")));
              controller.abort();
              signal?.throwIfAborted?.();
              throw Object.assign(new Error("Package manager invocation cancelled."), {
                code: "ABORT_ERR",
              });
            },
          },
        ),
      (error) => {
        assert.equal(error.exitCode, EXIT.CANCEL);
        assert.match(error.message, /Cancelled/i);
        return true;
      },
    );
    assert.ok(
      existsSync(path.join(targetDirectory, "package.json")),
      "cancellation must not delete generated files",
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("interactive prompts disabled under CI; package-manager adapters stay shell-free", async () => {
  const create = await import(
    pathToFileURL(path.join(repoRoot, "packages/create-next-foundation/dist/index.js")).href
  );
  const core = await import(
    pathToFileURL(path.join(repoRoot, "packages/generator-core/dist/index.js")).href
  );

  assert.equal(create.canUseInteractivePrompts({ CI: "true" }), false);
  assert.equal(create.canUseInteractivePrompts({ CI: "1" }), false);

  for (const manager of ["pnpm", "npm", "yarn", "bun"]) {
    const adapter = core.getPackageManagerAdapter(manager);
    for (const args of [
      adapter.installArgs(),
      adapter.installArgs({ offline: true }),
      adapter.addArgs(["zod"]),
      adapter.runScriptArgs("lint"),
    ]) {
      assert.ok(Array.isArray(args));
      assert.ok(args.every((part) => typeof part === "string"));
      assert.ok(!args.some((part) => /[;&|`$]/.test(part)));
    }
  }
});

test("representative profile dry-runs resolve without writing", async () => {
  const { runCreateCli, EXIT } = await import(
    pathToFileURL(path.join(repoRoot, "packages/create-next-foundation/dist/index.js")).href
  );
  const { PassThrough } = await import("node:stream");

  for (const profile of ["minimal", "public-web", "saas", "enterprise"]) {
    const parent = mkdtempSync(path.join(tmpdir(), `nf-p23-${profile}-`));
    const target = path.join(parent, `${profile}-app`);
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let out = "";
    let err = "";
    stdout.setEncoding("utf8");
    stderr.setEncoding("utf8");
    stdout.on("data", (chunk) => {
      out += chunk;
    });
    stderr.on("data", (chunk) => {
      err += chunk;
    });
    try {
      const result = await runCreateCli(
        [target, "--template", profile, "--pm", "pnpm", "--yes", "--dry-run"],
        { stdout, stderr },
      );
      assert.equal(result.exitCode, EXIT.SUCCESS, `${profile}: ${err}`);
      assert.match(out, /Dry run complete/);
      assert.equal(existsSync(path.join(target, "package.json")), false);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  }
});

test("offline create works when cwd is outside the monorepo (bundled assets)", async () => {
  const outside = makeTemp("nf-p23-outside-");
  const previous = process.cwd();
  try {
    process.chdir(outside);
    const { runCreateCli, EXIT } = await import(
      pathToFileURL(path.join(repoRoot, "packages/create-next-foundation/dist/index.js")).href
    );
    const { PassThrough } = await import("node:stream");
    const target = path.join(outside, "cwd-app");
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let err = "";
    stderr.setEncoding("utf8");
    stderr.on("data", (chunk) => {
      err += chunk;
    });
    const result = await runCreateCli(
      [target, "--template", "minimal", "--yes", "--skip-install", "--skip-git"],
      { stdout, stderr },
    );
    assert.equal(result.exitCode, EXIT.SUCCESS, err);
    assert.ok(existsSync(path.join(target, "src")));
    assert.ok(!readFileSync(path.join(target, "package.json"), "utf8").includes("workspace:"));
  } finally {
    process.chdir(previous);
    cleanupTemp(outside);
  }
});
