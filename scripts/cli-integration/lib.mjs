#!/usr/bin/env node
/**
 * Shared helpers for packed-CLI integration and compatibility checks (P23).
 * Installs create-next-foundation + next-foundation-cli from local tarballs outside
 * the monorepo so consumers mirror real `npx` / `npm install` usage.
 */

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const PACKAGES = [
  { dir: "packages/generator-core", name: "@next-foundation/generator-core" },
  { dir: "packages/create-next-foundation", name: "create-next-foundation" },
  { dir: "packages/next-foundation-cli", name: "next-foundation-cli" },
];

/**
 * Resolve package-manager spawn argv.
 * On Windows, Node refuses `.cmd`/`.bat` without a shell (CVE-2024-27980 → EINVAL).
 * Prefer `cmd.exe /d /s /c` over `shell: true` to avoid DEP0190 on Node 24+.
 */
export function resolvePmSpawn(manager, args = [], platform = process.platform) {
  if (platform === "win32") {
    return {
      command: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", manager, ...args],
    };
  }
  return { command: manager, args: [...args] };
}

/**
 * Absolute path as an npm `file:` dependency.
 *
 * Prefer a plain `file:` + forward-slash absolute path over `pathToFileURL().href`.
 * npm on Windows does not decode percent-encoded path segments in `file:` deps, so
 * Windows 8.3 temp roots (`…/RUNNER~1/…`) become `RUNNER%7E1` and fail with ENOENT.
 * Expand existing paths with `realpathSync` so short names resolve when possible.
 */
export function toFileDependency(absolutePath) {
  const resolved = path.resolve(absolutePath);
  const concrete = existsSync(resolved) ? realpathSync(resolved) : resolved;
  return `file:${concrete.replace(/\\/g, "/")}`;
}

function formatSpawnFailure(result) {
  const parts = [result.stderr, result.stdout, result.error?.message].filter(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
  return parts.join("\n") || `exit ${result.status ?? "null"}`;
}

export function assertBundledAssetsReady() {
  const marker = path.join(repoRoot, "packages/generator-core/assets/templates/base/package.json");
  if (!existsSync(marker)) {
    throw new Error(
      "Bundled assets missing. Run `pnpm --filter @next-foundation/generator-core run build` first.",
    );
  }
}

/**
 * Pack generator-core, create-next-foundation, and next-foundation-cli with lifecycle
 * scripts skipped (assets must already be built) to avoid racing parallel suites.
 */
export function packCliPackages(packDir) {
  assertBundledAssetsReady();
  mkdirSync(packDir, { recursive: true });
  const tarballs = {};

  for (const pkg of PACKAGES) {
    // pnpm pack rewrites workspace:* to concrete versions; npm pack does not.
    const packArgs = ["pack", "--pack-destination", packDir, "--ignore-scripts"];
    const invocation = resolvePmSpawn("pnpm", packArgs);
    const result = spawnSync(invocation.command, invocation.args, {
      cwd: path.join(repoRoot, pkg.dir),
      encoding: "utf8",
      shell: false,
      windowsHide: true,
    });
    if (result.status !== 0) {
      throw new Error(`pnpm pack failed for ${pkg.name}:\n${formatSpawnFailure(result)}`);
    }
  }

  for (const name of readdirSync(packDir)) {
    if (!name.endsWith(".tgz")) continue;
    if (name.includes("generator-core")) tarballs.core = path.join(packDir, name);
    else if (name.includes("create-next-foundation")) tarballs.create = path.join(packDir, name);
    else if (name.includes("next-foundation-cli")) tarballs.dev = path.join(packDir, name);
  }

  if (!tarballs.core || !tarballs.create || !tarballs.dev) {
    throw new Error(
      `Expected three packed tarballs, found: ${readdirSync(packDir).join(", ") || "(none)"}`,
    );
  }
  return tarballs;
}

/**
 * Install packed CLIs into a disposable consumer directory outside the monorepo.
 * Returns absolute paths to package roots and bin entrypoints.
 */
export function installPackedClis(installDir, tarballs) {
  mkdirSync(installDir, { recursive: true });
  const coreFile = toFileDependency(tarballs.core);
  writeFileSync(
    path.join(installDir, "package.json"),
    `${JSON.stringify(
      {
        name: "nf-cli-integration-consumer",
        private: true,
        type: "module",
        dependencies: {
          "@next-foundation/generator-core": coreFile,
          "create-next-foundation": toFileDependency(tarballs.create),
          "next-foundation-cli": toFileDependency(tarballs.dev),
        },
        overrides: {
          "@next-foundation/generator-core": coreFile,
        },
      },
      null,
      2,
    )}\n`,
  );

  const installInvocation = resolvePmSpawn("npm", ["install", "--ignore-scripts"]);
  const install = spawnSync(installInvocation.command, installInvocation.args, {
    cwd: installDir,
    encoding: "utf8",
    shell: false,
    windowsHide: true,
  });
  if (install.status !== 0) {
    throw new Error(`npm install of packed CLIs failed:\n${formatSpawnFailure(install)}`);
  }

  const coreRoot = path.join(installDir, "node_modules/@next-foundation/generator-core");
  const createRoot = path.join(installDir, "node_modules/create-next-foundation");
  const devRoot = path.join(installDir, "node_modules/next-foundation-cli");
  const createBin = path.join(createRoot, "dist/cli.js");
  const devBin = path.join(devRoot, "dist/cli.js");

  for (const required of [coreRoot, createRoot, devRoot, createBin, devBin]) {
    if (!existsSync(required)) {
      throw new Error(`Missing packed install path: ${required}`);
    }
  }

  return { coreRoot, createRoot, devRoot, createBin, devBin };
}

export function runNodeBin(binPath, args, options = {}) {
  const env = {
    ...process.env,
    CI: options.ci === false ? undefined : (options.env?.CI ?? process.env.CI ?? "true"),
    NEXT_TELEMETRY_DISABLED: "1",
    HUSKY: "0",
    ...options.env,
  };
  if (options.ci === false) delete env.CI;

  const result = spawnSync(process.execPath, [binPath, ...args], {
    cwd: options.cwd ?? process.cwd(),
    encoding: "utf8",
    env,
    shell: false,
    windowsHide: true,
    input: options.input,
    timeout: options.timeout,
  });

  return {
    status: result.status ?? (result.error ? 127 : 1),
    signal: result.signal,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error,
  };
}

export function runPm(manager, args, options = {}) {
  const invocation = resolvePmSpawn(manager, args);
  const result = spawnSync(invocation.command, invocation.args, {
    cwd: options.cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true",
      HUSKY: "0",
      NEXT_TELEMETRY_DISABLED: "1",
      ...options.env,
    },
    shell: false,
    windowsHide: true,
    timeout: options.timeout,
  });
  return {
    status: result.status ?? (result.error ? 127 : 1),
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error,
  };
}

/**
 * True when `command` resolves on PATH.
 * Linux has no `/usr/bin/command` binary (`command` is a shell builtin), so spawning
 * `command -v` with `shell: false` always ENOENTs there — prefer `which`, then `sh -c`.
 */
export function commandExists(command) {
  if (process.platform === "win32") {
    const result = spawnSync("where.exe", [command], {
      encoding: "utf8",
      shell: false,
      windowsHide: true,
    });
    return result.status === 0;
  }

  const which = spawnSync("which", [command], {
    encoding: "utf8",
    shell: false,
  });
  if (which.status === 0) return true;

  const builtin = spawnSync("sh", ["-c", 'command -v -- "$1"', "command-exists", command], {
    encoding: "utf8",
    shell: false,
  });
  return builtin.status === 0;
}

export function makeTemp(prefix) {
  return realpathSync(mkdtempSync(path.join(tmpdir(), prefix)));
}

export function cleanupTemp(dir) {
  if (!dir) return;
  try {
    const resolved = realpathSync(dir);
    if (resolved.startsWith(realpathSync(tmpdir()))) {
      rmSync(resolved, { recursive: true, force: true });
    }
  } catch {
    // Best-effort cleanup for disposable trees.
  }
}

/** Inspect a packed tarball listing without extracting (npm pack --dry-run style via tar -tzf). */
export function listTarballContents(tarballPath) {
  const result = spawnSync("tar", ["-tzf", tarballPath], {
    encoding: "utf8",
    shell: false,
  });
  if (result.status !== 0) {
    throw new Error(`tar -tzf failed for ${tarballPath}:\n${formatSpawnFailure(result)}`);
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function readShebang(filePath) {
  const fdContents = readFileSync(filePath, "utf8");
  const firstLine = fdContents.split(/\r?\n/, 1)[0] ?? "";
  return firstLine.startsWith("#!") ? firstLine : null;
}

export function isExecutableBitSet(filePath) {
  if (process.platform === "win32") return true;
  const mode = statSync(filePath).mode;
  return (mode & 0o111) !== 0;
}

/** Ensure Unix bin scripts are executable when installed from a pack (npm may clear bits). */
export function ensureUnixExecutable(filePath) {
  if (process.platform === "win32") return;
  if (!isExecutableBitSet(filePath)) {
    chmodSync(filePath, 0o755);
  }
}

export function assertNoWorkspaceLeak(projectRoot) {
  const pkg = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  const allDeps = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.optionalDependencies,
    ...pkg.peerDependencies,
  };
  for (const [name, version] of Object.entries(allDeps)) {
    if (
      typeof version === "string" &&
      (version.startsWith("workspace:") || version.includes("file:"))
    ) {
      throw new Error(`Generated dependency ${name}@${version} leaks monorepo linking`);
    }
    if (
      name.startsWith("@next-foundation/") ||
      name === "create-next-foundation" ||
      name === "next-foundation-cli"
    ) {
      throw new Error(`Generated app must not depend on ${name}`);
    }
  }
  if (existsSync(path.join(projectRoot, "pnpm-workspace.yaml"))) {
    throw new Error("Generated app must not include pnpm-workspace.yaml");
  }
}

export function parseSuiteArgs(argv = process.argv.slice(2)) {
  const options = {
    suite: "full",
    pm: "pnpm",
    profile: "minimal",
    keep: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--suite" && argv[i + 1]) {
      options.suite = argv[++i];
    } else if (arg.startsWith("--suite=")) {
      options.suite = arg.slice("--suite=".length);
    } else if (arg === "--pm" && argv[i + 1]) {
      options.pm = argv[++i];
    } else if (arg.startsWith("--pm=")) {
      options.pm = arg.slice("--pm=".length);
    } else if (arg === "--profile" && argv[i + 1]) {
      options.profile = argv[++i];
    } else if (arg.startsWith("--profile=")) {
      options.profile = arg.slice("--profile=".length);
    } else if (arg === "--keep") {
      options.keep = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}
