import {
  type InstallDependencies,
  listAvailableModules,
  loadModuleCatalog,
} from "@next-foundation/generator-core";

import { runAddCommand } from "./add.js";
import { resolveAssetRoots } from "./assets.js";
import { runDoctorCommand } from "./doctor.js";
import { CliError, EXIT, type ExitCode } from "./exit-codes.js";
import { runGenerateCommand } from "./generate.js";
import { parseDevCliArgs } from "./parse-args.js";
import { formatListSummary } from "./plan.js";
import { resolveProjectManifest } from "./project.js";

export type RunDevCliResult = {
  exitCode: ExitCode;
};

/**
 * Programmatic entry used by the bin and by tests. Never calls `process.exit`.
 */
export async function runDevCli(
  argv: readonly string[],
  io: {
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
    signal?: AbortSignal;
    install?: InstallDependencies;
  } = {},
): Promise<RunDevCliResult> {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;

  try {
    const parsed = parseDevCliArgs(argv);
    if (parsed.kind === "help") {
      stdout.write(parsed.output.endsWith("\n") ? parsed.output : `${parsed.output}\n`);
      return { exitCode: EXIT.SUCCESS };
    }
    if (parsed.kind === "version") {
      stdout.write(parsed.output);
      return { exitCode: EXIT.SUCCESS };
    }
    if (parsed.kind === "list") {
      const manifest = resolveProjectManifest(parsed.flags.cwd);
      const assets = resolveAssetRoots();
      const catalog = loadModuleCatalog(assets.modulesRoot);
      const available = listAvailableModules(catalog, manifest.data.modules);
      stdout.write(
        `${formatListSummary({
          projectRoot: manifest.projectRoot,
          installedModules: [...manifest.data.modules].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
          availableModules: available,
        })}\n`,
      );
      return { exitCode: EXIT.SUCCESS };
    }
    if (parsed.kind === "generate") {
      const generate = runGenerateCommand(parsed.flags, io);
      return { exitCode: generate.exitCode };
    }
    if (parsed.kind === "doctor") {
      const doctor = runDoctorCommand(parsed.flags, io);
      return { exitCode: doctor.exitCode };
    }

    const add = await runAddCommand(parsed.flags, io);
    return { exitCode: add.exitCode };
  } catch (error) {
    return handleRunError(error, stderr, argvIncludesVerbose(argv));
  }
}

function handleRunError(
  error: unknown,
  stderr: NodeJS.WritableStream,
  verbose: boolean,
): RunDevCliResult {
  if (error instanceof CliError) {
    stderr.write(`${error.message}\n`);
    if (verbose && error.causeError instanceof Error && error.exitCode === EXIT.INTERNAL) {
      stderr.write(`${error.causeError.stack ?? error.causeError.message}\n`);
    }
    return { exitCode: error.exitCode };
  }
  const message = error instanceof Error ? error.message : String(error);
  stderr.write(`${message}\n`);
  if (verbose && error instanceof Error && error.stack) {
    stderr.write(`${error.stack}\n`);
  }
  return { exitCode: EXIT.INTERNAL };
}

function argvIncludesVerbose(argv: readonly string[]): boolean {
  return argv.includes("--verbose");
}
