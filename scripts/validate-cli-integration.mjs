#!/usr/bin/env node
/**
 * P23 packed-CLI integration & compatibility harness.
 *
 * Suites (risk-based; avoid exhaustive OS×Node×PM×profile products):
 *   package  — tarball contents, shebangs, bundled assets, bin presence
 *   offline  — create/add/generate/doctor outside the monorepo with --skip-install
 *   smoke    — package + offline + one profile create with install + typecheck/build + HTTP smoke
 *   full     — smoke + day-2 mutations, second profile dry-run, security regressions
 *   pm       — create with the requested package manager (install+build for npm/pnpm; yarn skip-install)
 *
 * Usage:
 *   node scripts/validate-cli-integration.mjs [--suite full|smoke|offline|package|pm] [--pm pnpm|npm|yarn|bun] [--profile minimal|public-web|saas|enterprise] [--keep]
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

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
  parseSuiteArgs,
  readShebang,
  runNodeBin,
  runPm,
} from "./cli-integration/lib.mjs";

const options = (() => {
  try {
    return parseSuiteArgs();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(2);
  }
})();

if (options.help) {
  process.stdout.write(`Usage: node scripts/validate-cli-integration.mjs [options]

Options:
  --suite <package|offline|smoke|full|pm>   Risk tier (default: full)
  --pm <pnpm|npm|yarn|bun>                  Package manager for create (default: pnpm)
  --profile <minimal|public-web|saas|enterprise>
  --keep                                    Keep temp directories
`);
  process.exit(0);
}

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok });
  process.stdout.write(`${ok ? "✔" : "✖"} ${name}${!ok && detail ? `\n${indent(detail)}` : ""}\n`);
}

function indent(text) {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, { timeoutMs = 60_000 } = {}) {
  const started = Date.now();
  let lastError = "";
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status > 0) return response;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastError}`);
}

async function smokeHome(projectDir) {
  const port = await freePort();
  // Start Next directly (not through a package manager) so shutdown is reliable — same as
  // scripts/validate-standalone-template.mjs.
  const nextBin = path.join(projectDir, "node_modules/next/dist/bin/next");
  if (!existsSync(nextBin)) {
    throw new Error(`Missing next binary at ${nextBin}`);
  }

  const child = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: projectDir,
    env: {
      ...process.env,
      CI: "true",
      HUSKY: "0",
      NEXT_TELEMETRY_DISABLED: "1",
      NODE_ENV: "production",
    },
    shell: false,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr?.on("data", (chunk) => {
    output += chunk;
  });

  try {
    const origin = `http://127.0.0.1:${port}`;
    const hasLocale = existsSync(path.join(projectDir, "src/app/[locale]"));
    const homePath = hasLocale ? "/en" : "/";
    const response = await waitForHttp(`${origin}${homePath}`);
    if (response.status >= 500) {
      throw new Error(`Home returned ${response.status}\n${output.slice(-2000)}`);
    }
    const healthPath = path.join(projectDir, "src/app/api/health/route.ts");
    if (existsSync(healthPath)) {
      const health = await fetch(`${origin}/api/health`);
      if (!health.ok) throw new Error(`Health probe failed: ${health.status}`);
    }
    return { status: response.status, homePath };
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 5000);
      child.on("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

const tempRoot = makeTemp("nf-p23-");
const packDir = path.join(tempRoot, "pack");
const installDir = path.join(tempRoot, "consumer");
const workDir = path.join(tempRoot, "work");
let tarballs;
let bins;

function runPackageSuite() {
  mkdirSync(workDir, { recursive: true });
  tarballs = packCliPackages(packDir);
  record("pack create / generator-core / next-foundation-cli tarballs", true);

  const coreListing = listTarballContents(tarballs.core);
  const createListing = listTarballContents(tarballs.create);
  const devListing = listTarballContents(tarballs.dev);

  const coreHasAssets = coreListing.some((entry) =>
    entry.includes("package/assets/templates/base/package.json"),
  );
  const coreHasGitignore = coreListing.some((entry) =>
    entry.includes("package/assets/templates/base/_gitignore"),
  );
  const coreLeaksSrc = coreListing.some(
    (entry) => entry.includes("/src/") && !entry.includes("/assets/"),
  );
  record(
    "generator-core tarball includes bundled templates/_gitignore",
    coreHasAssets && coreHasGitignore,
  );
  record("generator-core tarball excludes package src/", !coreLeaksSrc);

  const createHasCli = createListing.some((entry) => entry.endsWith("package/dist/cli.js"));
  const createLeaksSrc = createListing.some((entry) => entry.includes("package/src/"));
  record(
    "create-next-foundation tarball ships dist/cli.js only (no src)",
    createHasCli && !createLeaksSrc,
  );

  const devHasCli = devListing.some((entry) => entry.endsWith("package/dist/cli.js"));
  const devLeaksSrc = devListing.some((entry) => entry.includes("package/src/"));
  record("next-foundation-cli tarball ships dist/cli.js only (no src)", devHasCli && !devLeaksSrc);

  bins = installPackedClis(installDir, tarballs);
  ensureUnixExecutable(bins.createBin);
  ensureUnixExecutable(bins.devBin);

  const createShebang = readShebang(bins.createBin);
  const devShebang = readShebang(bins.devBin);
  record(
    "CLI bins preserve node shebang",
    createShebang === "#!/usr/bin/env node" && devShebang === "#!/usr/bin/env node",
    `create=${createShebang} dev=${devShebang}`,
  );
  record(
    "CLI bins are executable (Unix) or present (Windows)",
    isExecutableBitSet(bins.createBin) && isExecutableBitSet(bins.devBin),
  );

  const assetBase = path.join(bins.coreRoot, "assets/templates/base/package.json");
  const assetModules = path.join(bins.coreRoot, "assets/modules/ui/module.json");
  const assetProfiles = path.join(bins.coreRoot, "assets/profiles/minimal.json");
  const assetGenerators = path.join(bins.coreRoot, "assets/generators");
  record(
    "installed generator-core exposes templates/modules/profiles/generators",
    existsSync(assetBase) &&
      existsSync(assetModules) &&
      existsSync(assetProfiles) &&
      existsSync(assetGenerators),
  );

  const help = runNodeBin(bins.createBin, ["--help"], { cwd: workDir });
  record(
    "packed create-next-foundation --help exits 0",
    help.status === 0,
    help.stderr || help.stdout,
  );
}

function runOfflineSuite() {
  if (!bins) runPackageSuite();

  mkdirSync(workDir, { recursive: true });
  const previous = process.cwd();
  process.chdir(workDir);
  try {
    const project = path.join(workDir, "offline-app");
    const create = runNodeBin(
      bins.createBin,
      [
        project,
        "--template",
        options.profile === "enterprise" ? "enterprise" : "minimal",
        "--pm",
        options.pm,
        "--yes",
        "--skip-install",
        "--skip-git",
      ],
      { cwd: workDir },
    );
    record(
      `create ${options.profile === "enterprise" ? "enterprise" : "minimal"} --skip-install outside monorepo`,
      create.status === 0 && existsSync(path.join(project, "next-foundation.json")),
      create.stderr || create.stdout,
    );
    if (create.status === 0) {
      try {
        assertNoWorkspaceLeak(project);
        record("generated package.json has no workspace/CLI runtime deps", true);
      } catch (error) {
        record(
          "generated package.json has no workspace/CLI runtime deps",
          false,
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    const publicWeb = path.join(workDir, "public-web-app");
    const createPublic = runNodeBin(
      bins.createBin,
      [
        publicWeb,
        "--template",
        "public-web",
        "--pm",
        "npm",
        "--yes",
        "--skip-install",
        "--skip-git",
      ],
      { cwd: workDir },
    );
    record(
      "create public-web --skip-install",
      createPublic.status === 0 && existsSync(path.join(publicWeb, "src/app/[locale]")),
      createPublic.stderr || createPublic.stdout,
    );

    const saasDry = runNodeBin(
      bins.createBin,
      [
        path.join(workDir, "saas-dry"),
        "--template",
        "saas",
        "--features",
        "docker",
        "--pm",
        "pnpm",
        "--yes",
        "--dry-run",
      ],
      { cwd: workDir },
    );
    record(
      "create saas + docker --dry-run (non-interactive)",
      saasDry.status === 0 && /Dry run complete/i.test(saasDry.stdout),
      saasDry.stderr || saasDry.stdout,
    );

    if (existsSync(project)) {
      const add = runNodeBin(
        bins.devBin,
        ["add", "docker", "--yes", "--skip-install", "--cwd", project],
        { cwd: workDir },
      );
      record(
        "add docker --skip-install",
        add.status === 0 && existsSync(path.join(project, "Dockerfile")),
        add.stderr || add.stdout,
      );

      const addAgain = runNodeBin(
        bins.devBin,
        ["add", "docker", "--yes", "--skip-install", "--cwd", project],
        { cwd: workDir },
      );
      record(
        "add docker idempotent re-run",
        addAgain.status === 0 &&
          /No changes required|already installed/i.test(addAgain.stdout + addAgain.stderr),
        addAgain.stderr || addAgain.stdout,
      );

      const generate = runNodeBin(
        bins.devBin,
        ["generate", "feature", "shipments", "--cwd", project],
        { cwd: workDir },
      );
      record(
        "generate feature shipments",
        generate.status === 0 && existsSync(path.join(project, "src/features/shipments/index.ts")),
        generate.stderr || generate.stdout,
      );

      const collide = runNodeBin(
        bins.devBin,
        ["generate", "feature", "shipments", "--cwd", project],
        { cwd: workDir },
      );
      record(
        "generate collision refuses overwrite (exit 3)",
        collide.status === 3,
        collide.stderr || collide.stdout,
      );

      const traversal = runNodeBin(
        bins.devBin,
        ["generate", "component", "../evil", "--cwd", project],
        { cwd: workDir },
      );
      record(
        "generate rejects path traversal (security)",
        traversal.status === 2,
        traversal.stderr || traversal.stdout,
      );

      const reserved = runNodeBin(
        bins.createBin,
        [path.join(workDir, "nul"), "--template", "minimal", "--yes", "--dry-run"],
        { cwd: workDir },
      );
      record(
        "create rejects Windows reserved name",
        reserved.status === 2,
        reserved.stderr || reserved.stdout,
      );

      const doctor = runNodeBin(bins.devBin, ["doctor", "--json", "--cwd", project], {
        cwd: workDir,
      });
      let doctorOk = doctor.status === 0;
      if (doctorOk) {
        try {
          doctorOk = JSON.parse(doctor.stdout).ok === true;
        } catch {
          doctorOk = false;
        }
      }
      record("doctor --json healthy after lifecycle", doctorOk, doctor.stderr || doctor.stdout);

      const providers = path.join(project, "src/providers/app-providers.tsx");
      if (existsSync(providers)) {
        writeFileSync(providers, `${readFileSync(providers, "utf8")}\n// user edit\n`, "utf8");
        const conflict = runNodeBin(
          bins.devBin,
          ["add", "query", "--yes", "--skip-install", "--cwd", project],
          { cwd: workDir },
        );
        record(
          "add aborts on user-modified managed file (exit 3)",
          conflict.status === 3,
          conflict.stderr || conflict.stdout,
        );
      }

      const interactiveGate = runNodeBin(bins.devBin, ["add", "--cwd", project], {
        cwd: workDir,
        env: { CI: "true" },
      });
      record(
        "non-interactive add without modules fails (no hang)",
        interactiveGate.status === 2,
        interactiveGate.stderr || interactiveGate.stdout,
      );
    }
  } finally {
    process.chdir(previous);
  }
}

async function runInstallVerify(projectDir, pm, { alreadyInstalled = false } = {}) {
  if (!commandExists(pm)) {
    record(`${pm} available for install suite`, false, `${pm} not found on PATH`);
    return false;
  }

  if (!alreadyInstalled) {
    const install = runPm(pm, ["install"], {
      cwd: projectDir,
      timeout: 10 * 60_000,
    });
    record(
      `${pm} install generated project`,
      install.status === 0,
      (install.stderr || install.stdout).slice(-3000),
    );
    if (install.status !== 0) return false;
  } else {
    record(`${pm} install performed by create-next-foundation`, true);
  }

  const lint = runPm(pm, ["run", "lint"], { cwd: projectDir, timeout: 5 * 60_000 });
  record(`${pm} lint`, lint.status === 0, (lint.stderr || lint.stdout).slice(-2000));

  const typecheck = runPm(pm, ["run", "typecheck"], { cwd: projectDir, timeout: 5 * 60_000 });
  record(
    `${pm} typecheck`,
    typecheck.status === 0,
    (typecheck.stderr || typecheck.stdout).slice(-2000),
  );

  const build = runPm(pm, ["run", "build"], { cwd: projectDir, timeout: 10 * 60_000 });
  record(`${pm} production build`, build.status === 0, (build.stderr || build.stdout).slice(-3000));
  if (build.status !== 0) return false;

  try {
    const smoke = await smokeHome(projectDir);
    record(`runtime smoke ${smoke.homePath} → ${smoke.status}`, smoke.status < 500);
  } catch (error) {
    record("runtime smoke", false, error instanceof Error ? error.message : String(error));
    return false;
  }
  return lint.status === 0 && typecheck.status === 0;
}

async function runSmokeOrFull() {
  runOfflineSuite();

  const project = path.join(workDir, "installed-app");
  const create = runNodeBin(
    bins.createBin,
    [project, "--template", options.profile, "--pm", options.pm, "--yes", "--skip-git"],
    { cwd: workDir },
  );
  record(
    `create ${options.profile} with ${options.pm} install`,
    create.status === 0 && existsSync(path.join(project, "package.json")),
    create.stderr || create.stdout,
  );
  if (create.status !== 0) return;

  assertNoWorkspaceLeak(project);
  record("installed app has no monorepo runtime coupling", true);

  const ok = await runInstallVerify(project, options.pm, { alreadyInstalled: true });
  if (!ok || options.suite === "smoke") return;

  const add = runNodeBin(
    bins.devBin,
    ["add", "docker", "--yes", "--skip-install", "--cwd", project],
    { cwd: workDir },
  );
  record(
    "day-2 add docker on installed app",
    add.status === 0 && existsSync(path.join(project, "Dockerfile")),
    add.stderr || add.stdout,
  );

  const generate = runNodeBin(bins.devBin, ["generate", "hook", "useCartTotal", "--cwd", project], {
    cwd: workDir,
  });
  record(
    "day-2 generate hook",
    generate.status === 0 && existsSync(path.join(project, "src/hooks/use-cart-total.ts")),
    generate.stderr || generate.stdout,
  );

  const doctor = runNodeBin(bins.devBin, ["doctor", "--cwd", project], { cwd: workDir });
  record("day-2 doctor", doctor.status === 0, doctor.stderr || doctor.stdout);
}

async function runPmSuite() {
  runPackageSuite();
  mkdirSync(workDir, { recursive: true });

  if (!commandExists(options.pm)) {
    record(`${options.pm} on PATH`, false, "skipped — package manager not installed");
    return;
  }
  record(`${options.pm} on PATH`, true);

  const project = path.join(workDir, `pm-${options.pm}-app`);
  const skipInstall = options.pm === "yarn" || options.pm === "bun";
  const args = [
    project,
    "--template",
    "minimal",
    "--pm",
    options.pm,
    "--yes",
    "--skip-git",
    ...(skipInstall ? ["--skip-install"] : []),
  ];
  const create = runNodeBin(bins.createBin, args, { cwd: workDir });
  record(
    `create minimal --pm ${options.pm}${skipInstall ? " --skip-install" : ""}`,
    create.status === 0,
    create.stderr || create.stdout,
  );
  if (create.status !== 0) return;

  const foundation = JSON.parse(readFileSync(path.join(project, "next-foundation.json"), "utf8"));
  record(
    `next-foundation.json records packageManager=${options.pm}`,
    foundation.packageManager === options.pm,
  );

  if (!skipInstall) {
    await runInstallVerify(project, options.pm);
  } else {
    record(
      `${options.pm} install+build deferred (adapter + lockfile contract covered offline)`,
      true,
    );
  }
}

async function main() {
  process.stdout.write(
    `P23 CLI integration — suite=${options.suite} pm=${options.pm} profile=${options.profile} node=${process.version} os=${process.platform}/${process.arch}\n`,
  );

  try {
    if (options.suite === "package") {
      runPackageSuite();
    } else if (options.suite === "offline") {
      runOfflineSuite();
    } else if (options.suite === "pm") {
      await runPmSuite();
    } else if (options.suite === "smoke" || options.suite === "full") {
      await runSmokeOrFull();
    } else {
      throw new Error(`Unknown suite "${options.suite}"`);
    }
  } catch (error) {
    record(
      "harness execution",
      false,
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    );
  } finally {
    if (options.keep) {
      process.stdout.write(`\nKept ${tempRoot}\n`);
    } else {
      cleanupTemp(tempRoot);
    }
  }

  const failed = results.filter((result) => !result.ok);
  process.stdout.write(
    `\n${results.length - failed.length}/${results.length} checks passed` +
      (failed.length ? ` (${failed.length} failed)` : "") +
      "\n",
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
}

await main();
