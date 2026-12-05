import * as p from "@clack/prompts";
import {
  applyModuleAdd,
  type ApplyModuleAddResult,
  type InstallDependencies,
  listAvailableModules,
  loadModuleCatalog,
  ModuleAddError,
  planModuleAdd,
  ProjectManifestError,
} from "@next-foundation/generator-core";

import { resolveAssetRoots } from "./assets.js";
import { CliError, EXIT } from "./exit-codes.js";
import { canUseInteractivePrompts } from "./interactive.js";
import { resolvePackageManager } from "./package-manager.js";
import { formatAddPlanSummary } from "./plan.js";
import { resolveProjectManifest } from "./project.js";
import type { ParsedAddFlags } from "./types.js";
import { readPackageVersion } from "./version.js";

export type RunAddResult = {
  exitCode: typeof EXIT.SUCCESS;
  result: ApplyModuleAddResult;
};

export async function runAddCommand(
  flags: ParsedAddFlags,
  io: {
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
    signal?: AbortSignal;
    install?: InstallDependencies;
  } = {},
): Promise<RunAddResult> {
  const stdout = io.stdout ?? process.stdout;
  const interactive = canUseInteractivePrompts();
  const assets = resolveAssetRoots();
  const catalog = loadModuleCatalog(assets.modulesRoot);
  const manifest = resolveProjectManifest(flags.cwd);
  const foundationVersion = readPackageVersion();

  let modules = [...flags.modules];
  if (modules.length === 0) {
    if (!interactive || flags.yes) {
      throw new CliError(
        "Pass one or more module ids (e.g. next-foundation-cli add auth), or run interactively in a TTY.",
        EXIT.VALIDATION,
      );
    }
    const available = listAvailableModules(catalog, manifest.data.modules);
    if (available.length === 0) {
      throw new CliError("All selectable modules are already installed.", EXIT.VALIDATION);
    }
    const picked = await p.multiselect({
      message: "Select modules to add",
      options: available.map((id) => ({ value: id, label: id })),
      required: true,
    });
    if (p.isCancel(picked)) {
      throw new CliError("Cancelled.", EXIT.CANCEL);
    }
    modules = [...picked].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  const packageManager = resolvePackageManager({
    explicit: flags.packageManager,
    projectRoot: manifest.projectRoot,
    foundation: manifest.data,
  });

  let plan;
  try {
    plan = planModuleAdd({
      projectRoot: manifest.projectRoot,
      catalog,
      requested: modules,
      foundationVersion,
      manifest,
    });
  } catch (error) {
    throw mapAddError(error);
  }

  const summary = formatAddPlanSummary(plan, {
    packageManager,
    skipInstall: flags.skipInstall,
    dryRun: flags.dryRun,
  });

  if (flags.dryRun) {
    stdout.write(`${summary}\n`);
    stdout.write("\nDry run complete — no files written, no install.\n");
    return {
      exitCode: EXIT.SUCCESS,
      result: { plan, applied: false, installed: false, rolledBack: false },
    };
  }

  if (plan.idempotent) {
    stdout.write(`${summary}\n`);
    return {
      exitCode: EXIT.SUCCESS,
      result: { plan, applied: false, installed: false, rolledBack: false },
    };
  }

  if (plan.conflicts.length > 0) {
    throw new CliError(
      formatAddPlanSummary(plan, {
        packageManager,
        skipInstall: flags.skipInstall,
        dryRun: false,
      }),
      EXIT.FS_SAFETY,
    );
  }

  if (interactive && !flags.yes) {
    stdout.write(`${summary}\n\n`);
    const confirmed = await p.confirm({
      message: "Apply these module changes?",
      initialValue: true,
    });
    if (p.isCancel(confirmed) || !confirmed) {
      throw new CliError("Cancelled.", EXIT.CANCEL);
    }
  } else {
    stdout.write(`${summary}\n`);
  }

  const spinner = interactive ? p.spinner() : null;
  spinner?.start("Applying module changes…");
  try {
    const result = await applyModuleAdd({
      projectRoot: manifest.projectRoot,
      catalog,
      requested: modules,
      foundationVersion,
      manifest,
      packageManager,
      skipInstall: flags.skipInstall,
      install: io.install,
      signal: io.signal,
      inheritStdio: Boolean(process.stdout.isTTY),
    });
    spinner?.stop(
      result.installed ? "Modules added and dependencies installed." : "Modules added.",
    );
    if (interactive) {
      p.outro(
        result.installed
          ? `Added: ${result.plan.modulesToAdd.join(", ") || "(none)"}`
          : `Added: ${result.plan.modulesToAdd.join(", ") || "(none)"}${flags.skipInstall ? " (install skipped)" : ""}`,
      );
    } else {
      stdout.write(
        `\nSuccess. Added modules: ${result.plan.modulesToAdd.join(", ") || "(none)"}\n`,
      );
    }
    return { exitCode: EXIT.SUCCESS, result };
  } catch (error) {
    spinner?.stop("Module add failed.");
    throw mapAddError(error);
  }
}

function mapAddError(error: unknown): CliError {
  if (error instanceof CliError) return error;
  if (error instanceof ProjectManifestError) {
    return new CliError(error.message, EXIT.VALIDATION, error);
  }
  if (error instanceof ModuleAddError) {
    const exitCode =
      error.code === "fs-safety"
        ? EXIT.FS_SAFETY
        : error.code === "external"
          ? EXIT.EXTERNAL
          : error.code === "conflict" || error.code === "validation"
            ? EXIT.VALIDATION
            : EXIT.INTERNAL;
    return new CliError(error.message, exitCode, error);
  }
  return new CliError(error instanceof Error ? error.message : String(error), EXIT.INTERNAL, error);
}
