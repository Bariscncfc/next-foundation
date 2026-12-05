import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as p from "@clack/prompts";
import {
  composeProject,
  type ComposeProjectResult,
  CompositionError,
  installDependencies,
  loadModuleCatalog,
  loadProfileCatalog,
} from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";
import { initGitRepository } from "./git.js";
import { canUseInteractivePrompts } from "./interactive.js";
import type { GenerationRequest, PackageManager } from "./types.js";

export type GenerateProjectResult = {
  composition: ComposeProjectResult;
  installed: boolean;
  gitInitialized: boolean;
};

/**
 * Write the project via `composeProject`, optionally install dependencies and init git.
 * On install failure the generated tree is preserved and recovery instructions are returned via CliError.
 */
export async function generateProject(
  request: GenerationRequest,
  options: {
    signal?: AbortSignal;
    /** Injected for tests to force install failures without a real package manager. */
    install?: typeof installDependencies;
    inheritStdio?: boolean;
  } = {},
): Promise<GenerateProjectResult> {
  const interactive = canUseInteractivePrompts();
  const signal = options.signal;
  throwIfAborted(signal);

  const modules = loadModuleCatalog(request.assets.modulesRoot);
  const profiles = loadProfileCatalog(request.assets.profilesRoot);
  const foundationVersion = readFoundationVersion();

  const spinner = interactive ? p.spinner() : null;
  spinner?.start("Generating project files…");
  let composition: ComposeProjectResult;
  try {
    composition = composeProject({
      targetRoot: request.targetDirectory,
      baseRoot: request.assets.baseRoot,
      catalog: modules,
      profiles,
      profile: request.profile,
      include: request.features,
      projectName: request.projectName,
      packageManager: request.packageManager,
      foundationVersion,
    });
    spinner?.stop("Project files written.");
  } catch (error) {
    spinner?.stop("Generation failed.");
    if (error instanceof CompositionError) {
      const exitCode = /empty output directory/i.test(error.message)
        ? EXIT.FS_SAFETY
        : EXIT.VALIDATION;
      throw new CliError(error.message, exitCode, error);
    }
    throw error;
  }

  throwIfAborted(signal);

  let installed = false;
  if (!request.skipInstall) {
    spinner?.start(`Installing dependencies with ${request.packageManager}…`);
    try {
      const install = options.install ?? installDependencies;
      const result = await install({
        manager: request.packageManager,
        cwd: request.targetDirectory,
        signal,
        // Show live install output on a TTY even for `--yes` non-interactive runs.
        inheritStdio: options.inheritStdio ?? Boolean(process.stdout.isTTY),
      });
      if (result.code !== 0) {
        const detail = [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
        throw new CliError(formatInstallFailure(request, detail), EXIT.EXTERNAL);
      }
      installed = true;
      spinner?.stop("Dependencies installed.");
    } catch (error) {
      spinner?.stop("Dependency install failed.");
      if (error instanceof CliError) throw error;
      if (isAbortError(error) || signal?.aborted) {
        throw new CliError("Cancelled.", EXIT.CANCEL, error);
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new CliError(formatInstallFailure(request, detail), EXIT.EXTERNAL, error);
    }
  }

  throwIfAborted(signal);

  let gitInitialized = false;
  if (request.initGit && !request.skipGit) {
    spinner?.start("Initializing Git repository…");
    try {
      await initGitRepository(request.targetDirectory, signal);
      gitInitialized = true;
      spinner?.stop("Git repository initialized.");
    } catch (error) {
      spinner?.stop("Git initialization failed.");
      throw error;
    }
  }

  return { composition, installed, gitInitialized };
}

export function formatNextSteps(
  request: GenerationRequest,
  result: Pick<GenerateProjectResult, "installed">,
): string {
  const cdPath = formatCdPath(request.targetDirectory);
  const run = runCommand(request.packageManager);
  const lines = [
    `Success! Created ${request.projectName} at ${request.targetDirectory}`,
    "",
    "Next steps:",
    `  cd ${cdPath}`,
  ];
  if (!result.installed) {
    lines.push(`  ${installCommand(request.packageManager)}`);
  }
  lines.push(`  ${run} dev`, "");
  lines.push(
    "Your app is a standalone Next.js project — no Next Foundation CLI is required at runtime.",
  );
  return lines.join("\n");
}

function formatInstallFailure(request: GenerationRequest, detail: string): string {
  const cdPath = formatCdPath(request.targetDirectory);
  const parts = [
    `Dependency installation with ${request.packageManager} failed.`,
    "Generated project files were preserved (nothing was deleted).",
    detail ? `Details: ${detail.slice(0, 2000)}` : undefined,
    "Recover with:",
    `  cd ${cdPath}`,
    `  ${installCommand(request.packageManager)}`,
    `  ${runCommand(request.packageManager)} dev`,
  ].filter((line): line is string => line !== undefined);
  return parts.join("\n");
}

function formatCdPath(targetDirectory: string): string {
  const relative = path.relative(process.cwd(), targetDirectory);
  const useAbsolute =
    relative.length === 0 || relative.startsWith("..") || path.isAbsolute(relative);
  const display = useAbsolute ? targetDirectory : relative;
  return display.includes(" ") ? `"${display}"` : display;
}

function installCommand(manager: PackageManager): string {
  switch (manager) {
    case "npm":
      return "npm install";
    case "yarn":
      return "yarn install";
    case "bun":
      return "bun install";
    default:
      return "pnpm install";
  }
}

function runCommand(manager: PackageManager): string {
  switch (manager) {
    case "npm":
      return "npm run";
    case "yarn":
      return "yarn";
    case "bun":
      return "bun run";
    default:
      return "pnpm";
  }
}

function readFoundationVersion(): string {
  try {
    const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url));
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version?: string };
    return manifest.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new CliError("Cancelled.", EXIT.CANCEL);
  }
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ABORT_ERR"
  );
}
