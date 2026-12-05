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
import { fileURLToPath, pathToFileURL } from "node:url";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const PACKAGES = [
  { dir: "packages/generator-core", name: "@next-foundation/generator-core" },
  { dir: "packages/create-next-foundation", name: "create-next-foundation" },
  { dir: "packages/next-foundation-cli", name: "next-foundation-cli" },
];

/** Resolve package-manager argv0 for spawnSync (Windows needs the `.cmd` shim). */
export function pmCommand(manager) {
  return process.platform === "win32" ? `${manager}.cmd` : manager;
}

/** Absolute path as an npm `file:` dependency (forward-slash form works on Windows). */
export function toFileDependency(absolutePath) {
  return pathToFileURL(path.resolve(absolutePath)).href;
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
    const result = spawnSync(
      pmCommand("pnpm"),
      ["pack", "--pack-destination", packDir, "--ignore-scripts"],
      {
        cwd: path.join(repoRoot, pkg.dir),
        encoding: "utf8",
        shell: false,
        windowsHide: true,
      },
    );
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

  const install = spawnSync(pmCommand("npm"), ["install", "--ignore-scripts"], {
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
  const result = spawnSync(pmCommand(manager), args, {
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

export function commandExists(command) {
  const probe = process.platform === "win32" ? "where" : "command";
  const args = process.platform === "win32" ? [command] : ["-v", command];
  const result = spawnSync(probe, args, { encoding: "utf8", shell: false, windowsHide: true });
  return result.status === 0;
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
