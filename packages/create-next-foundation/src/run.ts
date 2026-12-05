import * as p from "@clack/prompts";
import {
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  ProfileResolutionError,
  resolveProfile,
} from "@next-foundation/generator-core";

import { resolveAssetRoots } from "./assets.js";
import { CliError, EXIT, type ExitCode } from "./exit-codes.js";
import { assertSelectableFeatures } from "./features.js";
import { formatNextSteps, generateProject } from "./generate.js";
import { canUseInteractivePrompts } from "./interactive.js";
import { detectPackageManager } from "./package-manager.js";
import { parseCreateArgs } from "./parse-args.js";
import { formatConfigurationSummary } from "./plan.js";
import { resolveTargetDirectory } from "./target.js";
import type { GenerationRequest, ParsedCreateFlags } from "./types.js";
import { confirmPlan, runWizard } from "./wizard.js";

export type RunCreateCliResult = {
  exitCode: ExitCode;
  request?: GenerationRequest;
};

/**
 * Programmatic entry used by the bin and by tests. Never calls `process.exit`.
 */
export async function runCreateCli(
  argv: readonly string[],
  io: {
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
    signal?: AbortSignal;
  } = {},
): Promise<RunCreateCliResult> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  try {
    const parsed = parseCreateArgs(argv);
    if (parsed.kind === "help") {
      stdout.write(parsed.output.endsWith("\n") ? parsed.output : `${parsed.output}\n`);
      return { exitCode: EXIT.SUCCESS };
    }
    if (parsed.kind === "version") {
      stdout.write(parsed.output);
      return { exitCode: EXIT.SUCCESS };
    }

    const request = await buildGenerationRequest(parsed.flags);
    const modules = loadModuleCatalog(request.assets.modulesRoot);
    const profiles = loadProfileCatalog(request.assets.profilesRoot);
    const compositionPlan = composeProject({
      targetRoot: request.targetDirectory,
      baseRoot: request.assets.baseRoot,
      catalog: modules,
      profiles,
      profile: request.profile,
      include: request.features,
      dryRun: true,
      projectName: request.projectName,
      packageManager: request.packageManager,
    });

    const summary = formatConfigurationSummary(request, compositionPlan);
    const interactive = canUseInteractivePrompts();

    if (request.dryRun) {
      stdout.write(`${summary}\n`);
      stdout.write("\nDry run complete — no files written, no install, no git init.\n");
      return { exitCode: EXIT.SUCCESS, request };
    }

    if (interactive && !parsed.flags.yes) {
      await confirmPlan(summary);
    } else {
      stdout.write(`${summary}\n`);
    }

    const result = await generateProject(request, { signal: io.signal });
    const nextSteps = formatNextSteps(request, result);
    if (interactive) {
      p.outro(nextSteps);
    } else {
      stdout.write(`\n${nextSteps}\n`);
    }

    return { exitCode: EXIT.SUCCESS, request };
  } catch (error) {
    return handleRunError(error, stderr, argvIncludesVerbose(argv));
  }
}

async function buildGenerationRequest(flags: ParsedCreateFlags): Promise<GenerationRequest> {
  const assets = resolveAssetRoots();
  const modules = loadModuleCatalog(assets.modulesRoot);
  const profiles = loadProfileCatalog(assets.profilesRoot);
  const interactive = canUseInteractivePrompts() && !flags.yes;

  let directory: string;
  let profile: GenerationRequest["profile"];
  let features: string[];
  let packageManager: GenerationRequest["packageManager"];
  let initGit: boolean;

  if (interactive) {
    const wizard = await runWizard(flags, { modules, profiles });
    directory = wizard.directory;
    profile = wizard.profile;
    features = wizard.features;
    packageManager = wizard.packageManager;
    initGit = wizard.initGit;
  } else {
    if (flags.directory === undefined) {
      throw new CliError(
        "Project directory is required in non-interactive mode. Pass a directory argument, or run in a TTY without CI.",
        EXIT.VALIDATION,
      );
    }
    directory = flags.directory;

    if (flags.template !== undefined) {
      profile = flags.template;
    } else if (flags.yes) {
      profile = "minimal";
    } else {
      throw new CliError(
        'Profile is required in non-interactive mode. Pass --template <profile>, or use --yes for the "minimal" default.',
        EXIT.VALIDATION,
      );
    }

    features = flags.features ?? [];
    packageManager = flags.packageManager ?? detectPackageManager();
    initGit = !flags.skipGit;
  }

  assertSelectableFeatures(features, modules.manifests);

  const { targetDirectory, projectName } = resolveTargetDirectory(directory);

  let resolution;
  try {
    resolution = resolveProfile({
      profile,
      profiles: profiles.manifests,
      manifests: modules.manifests,
      include: features,
    });
  } catch (error) {
    if (error instanceof ProfileResolutionError) {
      throw new CliError(error.message, EXIT.VALIDATION, error);
    }
    throw error;
  }

  return {
    projectName,
    targetDirectory,
    profile,
    features,
    packageManager,
    skipInstall: flags.skipInstall,
    skipGit: flags.skipGit,
    dryRun: flags.dryRun,
    initGit: flags.skipGit ? false : initGit,
    verbose: flags.verbose,
    assets,
    resolution,
  };
}

function handleRunError(
  error: unknown,
  stderr: NodeJS.WritableStream,
  verbose: boolean,
): RunCreateCliResult {
  if (error instanceof CliError) {
    if (error.exitCode !== EXIT.CANCEL) {
      stderr.write(`Error: ${error.message}\n`);
    }
    if (verbose && error.causeError instanceof Error && error.exitCode === EXIT.INTERNAL) {
      stderr.write(`${error.causeError.stack ?? error.causeError.message}\n`);
    }
    return { exitCode: error.exitCode };
  }

  const message = error instanceof Error ? error.message : String(error);
  stderr.write(`Error: ${message}\n`);
  if (verbose && error instanceof Error && error.stack) {
    stderr.write(`${error.stack}\n`);
  }
  return { exitCode: EXIT.INTERNAL };
}

function argvIncludesVerbose(argv: readonly string[]): boolean {
  return argv.includes("--verbose");
}
