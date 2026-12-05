import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";

import {
  assertValidProjectName,
  canUseInteractivePrompts,
  CliError,
  detectPackageManager,
  EXIT,
  parseCreateArgs,
  parseFeaturesList,
  resolveTargetDirectory,
  runCreateCli,
} from "../packages/create-next-foundation/dist/index.js";

function collectStream() {
  const stream = new PassThrough();
  let text = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    text += chunk;
  });
  return {
    stream,
    text: () => text,
  };
}

test("parseCreateArgs: help and version", () => {
  const help = parseCreateArgs(["--help"]);
  assert.equal(help.kind, "help");
  assert.match(help.output, /create-next-foundation/);
  assert.match(help.output, /--template/);

  const version = parseCreateArgs(["--version"]);
  assert.equal(version.kind, "version");
  assert.match(version.output, /^\d+\.\d+\.\d+/);
});

test("parseCreateArgs: flags and feature list", () => {
  const parsed = parseCreateArgs([
    "my-app",
    "--template",
    "saas",
    "--features",
    "auth,docker,auth",
    "--pm",
    "npm",
    "--yes",
    "--dry-run",
    "--skip-install",
    "--skip-git",
  ]);
  assert.equal(parsed.kind, "run");
  assert.equal(parsed.flags.directory, "my-app");
  assert.equal(parsed.flags.template, "saas");
  assert.deepEqual(parsed.flags.features, ["auth", "docker"]);
  assert.equal(parsed.flags.packageManager, "npm");
  assert.equal(parsed.flags.yes, true);
  assert.equal(parsed.flags.dryRun, true);
  assert.equal(parsed.flags.skipInstall, true);
  assert.equal(parsed.flags.skipGit, true);
});

test("parseCreateArgs: rejects unknown template and pm", () => {
  assert.throws(
    () => parseCreateArgs(["app", "--template", "nope"]),
    (error) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.exitCode, EXIT.VALIDATION);
      assert.match(error.message, /Unknown profile/);
      return true;
    },
  );
  assert.throws(
    () => parseCreateArgs(["app", "--pm", "cargo"]),
    (error) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.exitCode, EXIT.VALIDATION);
      return true;
    },
  );
});

test("parseCreateArgs: unknown option exits as validation", () => {
  assert.throws(
    () => parseCreateArgs(["--unknown"]),
    (error) => {
      assert.ok(error instanceof CliError);
      assert.equal(error.exitCode, EXIT.VALIDATION);
      assert.match(error.message, /unknown option/i);
      return true;
    },
  );
});

test("parseFeaturesList dedupes and sorts", () => {
  assert.deepEqual(parseFeaturesList("query,auth,query"), ["auth", "query"]);
  assert.deepEqual(parseFeaturesList(""), []);
});

test("detectPackageManager reads npm_config_user_agent", () => {
  assert.equal(detectPackageManager("pnpm/12.23.0 npm/? node/v24.11.0"), "pnpm");
  assert.equal(detectPackageManager("npm/10.0.0 node/v24.11.0"), "npm");
  assert.equal(detectPackageManager("yarn/1.22.0 npm/?"), "yarn");
  assert.equal(detectPackageManager("bun/1.0.0 npm/?"), "bun");
  assert.equal(detectPackageManager(undefined), "pnpm");
});

test("canUseInteractivePrompts is false under CI", () => {
  assert.equal(canUseInteractivePrompts({ CI: "true" }), false);
  assert.equal(canUseInteractivePrompts({ CI: "1" }), false);
});

test("project name validation", () => {
  assert.doesNotThrow(() => assertValidProjectName("my-app"));
  assert.throws(
    () => assertValidProjectName("My App"),
    (error) => {
      assert.equal(error.exitCode, EXIT.VALIDATION);
      return true;
    },
  );
  assert.throws(
    () => assertValidProjectName("con"),
    (error) => {
      assert.equal(error.exitCode, EXIT.VALIDATION);
      return true;
    },
  );
});

test("resolveTargetDirectory rejects non-empty destinations", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-create-cli-"));
  const dir = path.join(parent, "occupied-app");
  try {
    mkdirSync(dir);
    writeFileSync(path.join(dir, "keep.txt"), "x");
    assert.throws(
      () => resolveTargetDirectory(dir),
      (error) => {
        assert.equal(error.exitCode, EXIT.FS_SAFETY);
        assert.match(error.message, /not empty/);
        return true;
      },
    );
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("runCreateCli: non-interactive dry-run resolves profile modules", async () => {
  const out = collectStream();
  const err = collectStream();
  const parent = mkdtempSync(path.join(tmpdir(), "nf-dry-"));
  const target = path.join(parent, "dry-run-app");
  try {
    const result = await runCreateCli(
      [target, "--template", "minimal", "--features", "auth", "--pm", "pnpm", "--dry-run", "--yes"],
      { stdout: out.stream, stderr: err.stream },
    );

    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.ok(result.request);
    assert.equal(result.request.profile, "minimal");
    assert.deepEqual(result.request.features, ["auth"]);
    assert.ok(result.request.resolution.selected.includes("auth"));
    assert.ok(result.request.resolution.selected.includes("ui"));
    assert.match(out.text(), /Dry run complete/);
    assert.match(out.text(), /\+ auth/);
    assert.equal(err.text(), "");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("runCreateCli: rejects storybook and openapi selections", async () => {
  for (const moduleId of ["storybook", "openapi"]) {
    const out = collectStream();
    const err = collectStream();
    const result = await runCreateCli(
      [`story-${moduleId}-app`, "--template", "minimal", "--features", moduleId, "--yes"],
      { stdout: out.stream, stderr: err.stream },
    );
    assert.equal(result.exitCode, EXIT.VALIDATION);
    assert.match(err.text(), new RegExp(moduleId));
  }
});

test("runCreateCli: unknown module fails validation", async () => {
  const out = collectStream();
  const err = collectStream();
  const result = await runCreateCli(
    ["bad-mod-app", "--template", "minimal", "--features", "not-a-module", "--yes"],
    { stdout: out.stream, stderr: err.stream },
  );
  assert.equal(result.exitCode, EXIT.VALIDATION);
  assert.match(err.text(), /Unknown module/);
});

test("runCreateCli: missing directory in non-interactive mode fails without hanging", async () => {
  const previous = process.env.CI;
  process.env.CI = "true";
  try {
    const out = collectStream();
    const err = collectStream();
    const result = await runCreateCli(["--template", "minimal", "--yes"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.VALIDATION);
    assert.match(err.text(), /directory is required/i);
  } finally {
    if (previous === undefined) delete process.env.CI;
    else process.env.CI = previous;
  }
});

test("runCreateCli: --yes defaults template to minimal", async () => {
  const out = collectStream();
  const err = collectStream();
  const dir = mkdtempSync(path.join(tmpdir(), "nf-yes-"));
  const target = path.join(dir, "fresh-app");
  try {
    const result = await runCreateCli([target, "--yes", "--dry-run"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.SUCCESS, err.text());
    assert.equal(result.request?.profile, "minimal");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runCreateCli: non-empty target returns exit 3", async () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-occupied-"));
  const dir = path.join(parent, "taken-app");
  mkdirSync(dir);
  writeFileSync(path.join(dir, "file.txt"), "nope");
  const out = collectStream();
  const err = collectStream();
  try {
    const result = await runCreateCli([dir, "--template", "minimal", "--yes", "--dry-run"], {
      stdout: out.stream,
      stderr: err.stream,
    });
    assert.equal(result.exitCode, EXIT.FS_SAFETY);
    assert.match(err.text(), /not empty/);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("CliError cancel code is 130", () => {
  const error = new CliError("Cancelled.", EXIT.CANCEL);
  assert.equal(error.exitCode, 130);
});

test("empty destination directory is accepted", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-empty-"));
  const dir = path.join(parent, "empty-app");
  mkdirSync(dir);
  try {
    const resolved = resolveTargetDirectory(dir);
    assert.equal(resolved.targetDirectory, dir);
    assert.equal(resolved.projectName, "empty-app");
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test("nested relative target resolves project name from basename", () => {
  const parent = mkdtempSync(path.join(tmpdir(), "nf-parent-"));
  try {
    const resolved = resolveTargetDirectory(path.join(parent, "widgets"));
    assert.equal(resolved.projectName, "widgets");
    assert.equal(resolved.targetDirectory, path.join(parent, "widgets"));
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
