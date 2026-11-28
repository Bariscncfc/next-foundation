#!/usr/bin/env node
// Proves that templates/base works as a standalone application outside this monorepo.
//
// It copies the canonical template to a temporary directory, installs dependencies from the npm
// registry (network required), and validates:
//   - dependency installation, ESLint, Prettier, TypeScript, and the production build;
//   - architecture rules: valid imports pass and a deliberately invalid import fails;
//   - no unpublished workspace dependency and no monorepo-relative configuration paths;
//   - Git hook lifecycle: no repository, no git binary, CI, HUSKY=0, and omitted dev dependencies
//     never fail installation;
//   - hook behavior in a throw-away Git repository: staged-file linting and formatting, preservation
//     of unstaged changes, and Conventional Commit validation.
//
// Nothing here touches this repository's Git state or working tree.
//
// Usage: node scripts/validate-standalone-template.mjs [--keep]

import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(repoRoot, "templates", "base");
const keep = process.argv.includes("--keep");

const baseEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
// Lifecycle tests must observe the real defaults, so ambient CI/HUSKY settings are removed.
delete baseEnv.CI;
delete baseEnv.HUSKY;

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

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", env: baseEnv, ...options });
  return {
    status: result.status ?? (result.error ? 127 : 1),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function check(name, command, args, options, expectation = (result) => result.status === 0) {
  const result = run(command, args, options);
  record(name, expectation(result), result.output.split("\n").slice(-25).join("\n"));
  return result;
}

const tempRoot = realpathSync(os.tmpdir());
const appDir = path.join(
  realpathSync(mkdtempSync(path.join(tempRoot, "next-foundation-standalone-"))),
  "app",
);

function cleanup() {
  const parent = path.dirname(appDir);
  if (keep) {
    process.stdout.write(`\nKept ${appDir}\n`);
  } else if (
    path.dirname(parent) === tempRoot &&
    path.basename(parent).startsWith("next-foundation-standalone-")
  ) {
    rmSync(parent, { recursive: true, force: true });
  }
}

function listTextFiles(root) {
  const skipped = new Set(["node_modules", ".next", ".git", "pnpm-lock.yaml"]);
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skipped.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!/\.(svg|ico|png|jpg)$/.test(entry.name)) files.push(full);
    }
  };
  walk(root);
  return files;
}

function write(relativePath, contents) {
  const target = path.join(appDir, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contents);
}

function git(args, options = {}) {
  return run("git", args, { cwd: appDir, ...options });
}

function main() {
  // ---------------------------------------------------------------- copy and install
  cpSync(templateDir, appDir, {
    recursive: true,
    filter: (source) => !["node_modules", ".next"].includes(path.basename(source)),
  });
  record(
    "copied templates/base outside the monorepo",
    existsSync(path.join(appDir, "package.json")),
  );

  const install = check("pnpm install (no Git repository present)", "pnpm", ["install"], {
    cwd: appDir,
  });
  record(
    "install without a Git repository reports skipped hooks instead of failing",
    install.status === 0 && /Git hooks not installed: \.git can't be found/.test(install.output),
    install.output,
  );

  // ---------------------------------------------------------------- standalone guarantees
  const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));
  const declared = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies });
  const unpublished = declared.filter(
    ([name, specifier]) =>
      name.startsWith("@next-foundation/") ||
      ["create-next-foundation", "next-foundation-cli"].includes(name) ||
      /^(workspace|link|file|portal|catalog):/.test(specifier),
  );
  record(
    "package.json has no unpublished workspace dependency",
    unpublished.length === 0,
    JSON.stringify(unpublished),
  );

  const lockfile = existsSync(path.join(appDir, "pnpm-lock.yaml"))
    ? readFileSync(path.join(appDir, "pnpm-lock.yaml"), "utf8")
    : "";
  record(
    "lockfile references no workspace or linked package",
    !/workspace:|link:\.\./.test(lockfile),
  );

  const monorepoReference =
    /@next-foundation\/|packages\/shared-config|workspace:|catalog:|\.\.\/\.\.\//;
  const offenders = listTextFiles(appDir)
    .filter((file) => !file.endsWith("README.md"))
    .filter((file) => monorepoReference.test(readFileSync(file, "utf8")))
    .map((file) => path.relative(appDir, file));
  record(
    "no monorepo-relative configuration paths or package references",
    offenders.length === 0,
    offenders.join("\n"),
  );

  // ---------------------------------------------------------------- quality gates
  check("prettier --check (format:check)", "pnpm", ["run", "format:check"], { cwd: appDir });
  check("eslint (lint)", "pnpm", ["run", "lint"], { cwd: appDir });
  check("tsc (typecheck)", "pnpm", ["run", "typecheck"], { cwd: appDir });

  // Architecture: valid imports pass, a deliberately invalid import fails. Files are removed after.
  write(
    "src/features/demo/components/demo.tsx",
    `export function Demo() {\n  return <p>demo</p>;\n}\n`,
  );
  write("src/features/demo/index.ts", `export { Demo } from "./components/demo";\n`);
  write(
    "src/app/demo-valid/page.tsx",
    `import { Demo } from "@/features/demo";\n\nexport default function Page() {\n  return <Demo />;\n}\n`,
  );
  write(
    "src/app/demo-invalid/page.tsx",
    `import { Demo } from "@/features/demo/components/demo";\n\nexport default function Page() {\n  return <Demo />;\n}\n`,
  );
  check(
    "valid feature public-API import passes ESLint",
    "pnpm",
    ["exec", "eslint", "src/app/demo-valid/page.tsx"],
    {
      cwd: appDir,
    },
  );
  check(
    "deliberately invalid deep feature import fails ESLint (boundaries/dependencies)",
    "pnpm",
    ["exec", "eslint", "src/app/demo-invalid/page.tsx"],
    { cwd: appDir },
    (result) => result.status !== 0 && result.output.includes("boundaries/dependencies"),
  );
  rmSync(path.join(appDir, "src/app/demo-invalid"), { recursive: true });
  rmSync(path.join(appDir, "src/app/demo-valid"), { recursive: true });
  rmSync(path.join(appDir, "src/features"), { recursive: true });

  check("next build (build)", "pnpm", ["run", "build"], { cwd: appDir });

  // ---------------------------------------------------------------- hook lifecycle
  const hooksPath = () => git(["config", "--get", "core.hooksPath"]).output.trim();

  check("git init", "git", ["init", "-q", "-b", "main"], { cwd: appDir });
  git(["config", "user.email", "validation@example.invalid"]);
  git(["config", "user.name", "Validation"]);

  const withCi = run("pnpm", ["run", "prepare"], { cwd: appDir, env: { ...baseEnv, CI: "true" } });
  record("prepare skips hook installation in CI", withCi.status === 0 && hooksPath() === "");

  const disabled = run("pnpm", ["run", "prepare"], {
    cwd: appDir,
    env: { ...baseEnv, HUSKY: "0" },
  });
  record(
    "prepare skips hook installation when HUSKY=0",
    disabled.status === 0 && hooksPath() === "",
  );

  const nodeDir = path.dirname(process.execPath);
  const noGitDir = mkdtempSync(path.join(tempRoot, "next-foundation-nogit-"));
  const withoutGit = run(process.execPath, ["scripts/prepare-hooks.mjs"], {
    cwd: appDir,
    env: { ...baseEnv, PATH: noGitDir },
  });
  rmSync(noGitDir, { recursive: true, force: true });
  record(
    "prepare succeeds when the git binary is unavailable",
    withoutGit.status === 0 &&
      /git command not found/.test(withoutGit.output) &&
      hooksPath() === "",
    `${nodeDir}\n${withoutGit.output}`,
  );

  const emptyDir = mkdtempSync(path.join(tempRoot, "next-foundation-nohusky-"));
  mkdirSync(path.join(emptyDir, "scripts"));
  cpSync(
    path.join(appDir, "scripts", "prepare-hooks.mjs"),
    path.join(emptyDir, "scripts", "prepare-hooks.mjs"),
  );
  const withoutHusky = run(process.execPath, ["scripts/prepare-hooks.mjs"], { cwd: emptyDir });
  rmSync(emptyDir, { recursive: true, force: true });
  record(
    "prepare succeeds when husky is not installed (omitted dev dependencies)",
    withoutHusky.status === 0 && /Git hooks not installed/.test(withoutHusky.output),
    withoutHusky.output,
  );

  const enabled = run("pnpm", ["run", "prepare"], { cwd: appDir });
  record(
    "prepare installs hooks in a Git repository",
    enabled.status === 0 && hooksPath() === ".husky/_",
    enabled.output,
  );

  // ---------------------------------------------------------------- hook behavior
  git(["add", "-A"]);
  check(
    "initial commit (hooks bypassed for the baseline only)",
    "git",
    ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "chore: baseline"],
    {
      cwd: appDir,
    },
  );
  const commitCount = () => Number(git(["rev-list", "--count", "HEAD"]).output.trim());

  write(
    "src/lib/unsafe.ts",
    `async function save(): Promise<void> {\n  await Promise.resolve();\n}\n\nexport function run(): void {\n  save();\n}\n`,
  );
  git(["add", "src/lib/unsafe.ts"]);
  const before = commitCount();
  const blocked = git(["commit", "-m", "feat: add unsafe code"]);
  record(
    "pre-commit blocks staged code that fails ESLint",
    blocked.status !== 0 && commitCount() === before && /no-floating-promises/.test(blocked.output),
    blocked.output,
  );
  git(["reset", "-q", "HEAD", "src/lib/unsafe.ts"]);
  rmSync(path.join(appDir, "src/lib/unsafe.ts"));

  write("src/lib/tracked.ts", `export const tracked = 1;\n`);
  git(["add", "src/lib/tracked.ts"]);
  git(["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "chore: add tracked file"]);

  write("src/lib/unformatted.ts", `export const   value   =   1\n`);
  write("src/lib/tracked.ts", `export const   tracked   =   2\n`); // unstaged change, must survive
  git(["add", "src/lib/unformatted.ts"]);
  const formatted = git(["commit", "-m", "feat: add unformatted file"]);
  const committed = git(["show", "HEAD:src/lib/unformatted.ts"]).output;
  record(
    "pre-commit formats staged files before committing",
    formatted.status === 0 && committed === "export const value = 1;\n",
    `${formatted.output}\n${committed}`,
  );
  record(
    "pre-commit preserves unrelated unstaged changes",
    readFileSync(path.join(appDir, "src/lib/tracked.ts"), "utf8") ===
      `export const   tracked   =   2\n` &&
      git(["status", "--porcelain", "src/lib/tracked.ts"]).output.startsWith(" M"),
  );
  git(["checkout", "--", "src/lib/tracked.ts"]);

  write("src/lib/message.ts", `export const message = "ok";\n`);
  git(["add", "src/lib/message.ts"]);
  const beforeMessage = commitCount();
  const badMessage = git(["commit", "-m", "added some stuff"]);
  record(
    "commit-msg rejects a non-conventional message",
    badMessage.status !== 0 &&
      commitCount() === beforeMessage &&
      /subject may not be empty|type may not be empty/.test(badMessage.output),
    badMessage.output,
  );
  const goodMessage = git(["commit", "-m", "feat(lib): add message constant"]);
  record(
    "commit-msg accepts a conventional message",
    goodMessage.status === 0 && commitCount() === beforeMessage + 1,
    goodMessage.output,
  );

  write("src/lib/skipped.ts", `export const skipped = "ok";\n`);
  git(["add", "src/lib/skipped.ts"]);
  const skipped = git(["commit", "-m", "not conventional on purpose"], {
    env: { ...baseEnv, HUSKY: "0" },
  });
  record("HUSKY=0 explicitly disables hooks at commit time", skipped.status === 0, skipped.output);
}

try {
  main();
} catch (error) {
  record(`unexpected error: ${error instanceof Error ? error.message : String(error)}`, false);
} finally {
  cleanup();
}

const failed = results.filter((result) => !result.ok);
process.stdout.write(`\n${results.length - failed.length}/${results.length} checks passed.\n`);
process.exitCode = failed.length === 0 ? 0 : 1;
