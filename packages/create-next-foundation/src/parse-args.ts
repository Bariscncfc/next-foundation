import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Command, CommanderError } from "commander";

import { CliError, EXIT } from "./exit-codes.js";
import { assertProfileId, parseFeaturesList } from "./features.js";
import { isPackageManager } from "./package-manager.js";
import type { ParsedCreateFlags } from "./types.js";

function readPackageVersion(): string {
  const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url));
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { version: string };
  return manifest.version;
}

export type ParseArgsResult =
  | { kind: "help"; output: string }
  | { kind: "version"; output: string }
  | { kind: "run"; flags: ParsedCreateFlags };

/**
 * Parse argv with Commander. Help/version are returned as data so callers control IO + exit codes.
 */
export function parseCreateArgs(argv: readonly string[]): ParseArgsResult {
  let helpOutput = "";
  const program = new Command();
  program
    .name("create-next-foundation")
    .description("Scaffold a new Next Foundation Next.js application")
    .argument("[directory]", "Project directory (relative or absolute; `.` if empty)")
    .option("-t, --template <profile>", "Profile preset: minimal | enterprise | saas | public-web")
    .option("-f, --features <list>", "Comma-separated module ids to add beyond the profile")
    .option("--pm <manager>", "Package manager: pnpm | npm | yarn | bun")
    .option("-y, --yes", "Accept defaults and run non-interactively", false)
    .option("--dry-run", "Print the resolved plan without writing files", false)
    .option("--skip-install", "Skip package manager install after generation", false)
    .option("--skip-git", "Skip git init in the target directory", false)
    .option("--verbose", "Enable detailed diagnostic output", false)
    .version(readPackageVersion(), "-v, --version", "Show CLI version")
    .helpOption("-h, --help", "Show help")
    .configureOutput({
      writeOut: (str) => {
        helpOutput += str;
      },
      writeErr: (str) => {
        helpOutput += str;
      },
    })
    .exitOverride();

  program.configureHelp({
    helpWidth: 100,
  });

  try {
    program.parse([...argv], { from: "user" });
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === "commander.helpDisplayed") {
        return {
          kind: "help",
          output: helpOutput.length > 0 ? helpOutput : program.helpInformation(),
        };
      }
      if (error.code === "commander.version") {
        return { kind: "version", output: `${readPackageVersion()}\n` };
      }
      const message = error.message.replace(/^error: /i, "");
      throw new CliError(message, EXIT.VALIDATION, error);
    }
    throw error;
  }

  const opts = program.opts<{
    template?: string;
    features?: string;
    pm?: string;
    yes?: boolean;
    dryRun?: boolean;
    skipInstall?: boolean;
    skipGit?: boolean;
    verbose?: boolean;
  }>();
  const directoryArg = program.args[0];

  let template: ParsedCreateFlags["template"];
  if (opts.template !== undefined) {
    template = assertProfileId(opts.template);
  }

  let packageManager: ParsedCreateFlags["packageManager"];
  if (opts.pm !== undefined) {
    if (!isPackageManager(opts.pm)) {
      throw new CliError(
        `Invalid package manager "${opts.pm}". Choose one of: pnpm, npm, yarn, bun.`,
        EXIT.VALIDATION,
      );
    }
    packageManager = opts.pm;
  }

  return {
    kind: "run",
    flags: {
      directory: directoryArg,
      template,
      features: opts.features !== undefined ? parseFeaturesList(opts.features) : undefined,
      packageManager,
      yes: Boolean(opts.yes),
      dryRun: Boolean(opts.dryRun),
      skipInstall: Boolean(opts.skipInstall),
      skipGit: Boolean(opts.skipGit),
      verbose: Boolean(opts.verbose),
    },
  };
}
