import { Command, CommanderError } from "commander";

import { CliError, EXIT } from "./exit-codes.js";
import { isPackageManager } from "./package-manager.js";
import type { ParsedAddFlags, ParsedListFlags } from "./types.js";
import { readPackageVersion } from "./version.js";

export type ParseArgsResult =
  | { kind: "help"; output: string }
  | { kind: "version"; output: string }
  | { kind: "add"; flags: ParsedAddFlags }
  | { kind: "list"; flags: ParsedListFlags }
  | { kind: "deferred"; command: "generate" | "doctor"; message: string };

/**
 * Parse argv with Commander. Help/version are returned as data so callers control IO + exit codes.
 */
export function parseDevCliArgs(argv: readonly string[]): ParseArgsResult {
  let selected: ParseArgsResult | undefined;

  const program = new Command();
  program
    .name("next-foundation-cli")
    .description("Day-2 Next Foundation CLI (add modules into an existing project)")
    .option("--verbose", "Enable detailed diagnostic output", false)
    .version(readPackageVersion(), "-v, --version", "Show CLI version")
    .helpOption("-h, --help", "Show help")
    .configureOutput({
      writeOut: () => {
        /* captured via exitOverride */
      },
      writeErr: () => {
        /* captured via exitOverride */
      },
    })
    .exitOverride()
    .action(() => {
      selected = { kind: "help", output: program.helpInformation() };
    });

  program
    .command("add")
    .description("Add one or more modules to the current Next Foundation project")
    .argument("[modules...]", "Module ids to add (e.g. auth query docker)")
    .option("-y, --yes", "Skip confirmation prompts", false)
    .option("--dry-run", "Print the plan without writing files or installing", false)
    .option("--skip-install", "Skip package manager install after file updates", false)
    .option("--pm <manager>", "Package manager: pnpm | npm | yarn | bun")
    .option("--cwd <path>", "Project directory (defaults to walking up from cwd)")
    .option("--verbose", "Enable detailed diagnostic output", false)
    .action((modules: string[], opts: Record<string, unknown>, command: Command) => {
      const globalVerbose = Boolean(command.parent?.opts<{ verbose?: boolean }>().verbose);
      let packageManager: ParsedAddFlags["packageManager"];
      const pm = opts.pm;
      if (typeof pm === "string") {
        if (!isPackageManager(pm)) {
          throw new CliError(
            `Invalid package manager "${pm}". Choose one of: pnpm, npm, yarn, bun.`,
            EXIT.VALIDATION,
          );
        }
        packageManager = pm;
      }
      selected = {
        kind: "add",
        flags: {
          modules: Array.isArray(modules) ? [...modules] : [],
          yes: Boolean(opts.yes),
          dryRun: Boolean(opts.dryRun),
          skipInstall: Boolean(opts.skipInstall),
          packageManager,
          verbose: Boolean(opts.verbose) || globalVerbose,
          cwd: typeof opts.cwd === "string" ? opts.cwd : undefined,
        },
      };
    });

  program
    .command("list")
    .description("List installed and available modules")
    .option("--cwd <path>", "Project directory (defaults to walking up from cwd)")
    .option("--verbose", "Enable detailed diagnostic output", false)
    .action((opts: Record<string, unknown>, command: Command) => {
      const globalVerbose = Boolean(command.parent?.opts<{ verbose?: boolean }>().verbose);
      selected = {
        kind: "list",
        flags: {
          verbose: Boolean(opts.verbose) || globalVerbose,
          cwd: typeof opts.cwd === "string" ? opts.cwd : undefined,
        },
      };
    });

  program
    .command("generate")
    .alias("g")
    .description("Scaffold feature/component/hook/service (planned for P22)")
    .argument("[schematic]")
    .argument("[name]")
    .allowUnknownOption(true)
    .action(() => {
      selected = {
        kind: "deferred",
        command: "generate",
        message:
          "The generate command is not implemented yet (planned for P22 — Code Generators & Doctor).",
      };
    });

  program
    .command("doctor")
    .description("Project health diagnostics (planned for P22)")
    .allowUnknownOption(true)
    .action(() => {
      selected = {
        kind: "deferred",
        command: "doctor",
        message:
          "The doctor command is not implemented yet (planned for P22 — Code Generators & Doctor).",
      };
    });

  program.configureHelp({
    helpWidth: 100,
  });

  try {
    program.parse([...argv], { from: "user" });
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === "commander.helpDisplayed") {
        return { kind: "help", output: program.helpInformation() };
      }
      if (error.code === "commander.version") {
        return { kind: "version", output: `${readPackageVersion()}\n` };
      }
      const message = error.message.replace(/^error: /i, "");
      throw new CliError(message, EXIT.VALIDATION, error);
    }
    if (error instanceof CliError) throw error;
    throw error;
  }

  if (selected === undefined) {
    return { kind: "help", output: program.helpInformation() };
  }
  return selected;
}
