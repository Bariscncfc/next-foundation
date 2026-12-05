import { isSchematicId, SCHEMATIC_IDS } from "@next-foundation/generator-core";
import { Command, CommanderError } from "commander";

import { CliError, EXIT } from "./exit-codes.js";
import { isPackageManager } from "./package-manager.js";
import type {
  ParsedAddFlags,
  ParsedDoctorFlags,
  ParsedGenerateFlags,
  ParsedListFlags,
} from "./types.js";
import { readPackageVersion } from "./version.js";

export type ParseArgsResult =
  | { kind: "help"; output: string }
  | { kind: "version"; output: string }
  | { kind: "add"; flags: ParsedAddFlags }
  | { kind: "list"; flags: ParsedListFlags }
  | { kind: "generate"; flags: ParsedGenerateFlags }
  | { kind: "doctor"; flags: ParsedDoctorFlags };

/**
 * Parse argv with Commander. Help/version are returned as data so callers control IO + exit codes.
 */
export function parseDevCliArgs(argv: readonly string[]): ParseArgsResult {
  let selected: ParseArgsResult | undefined;
  let helpOutput = "";

  const program = new Command();
  program
    .name("next-foundation-cli")
    .description(
      "Day-2 Next Foundation CLI (add modules, generate code, and run doctor diagnostics)",
    )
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
    .description(`Scaffold code (${SCHEMATIC_IDS.join(", ")}) following project conventions`)
    .argument("<schematic>", `One of: ${SCHEMATIC_IDS.join(", ")}`)
    .argument("<name>", "Name of the artifact to generate")
    .option("--feature <feature>", "Colocate under src/features/<feature>/")
    .option("--client", 'Emit a Client Component ("use client")', false)
    .option("--path <route>", "App Router path segments for page (e.g. dashboard/settings)")
    .option("--dry-run", "Print the plan without writing files", false)
    .option("--cwd <path>", "Project directory (defaults to walking up from cwd)")
    .option("--verbose", "Enable detailed diagnostic output", false)
    .action((schematic: string, name: string, opts: Record<string, unknown>, command: Command) => {
      const globalVerbose = Boolean(command.parent?.opts<{ verbose?: boolean }>().verbose);
      if (!isSchematicId(schematic)) {
        throw new CliError(
          `Unknown schematic "${schematic}". Choose one of: ${SCHEMATIC_IDS.join(", ")}.`,
          EXIT.VALIDATION,
        );
      }
      if (typeof name !== "string" || name.trim().length === 0) {
        throw new CliError("A non-empty name is required.", EXIT.VALIDATION);
      }
      selected = {
        kind: "generate",
        flags: {
          schematic,
          name: name.trim(),
          feature: typeof opts.feature === "string" ? opts.feature : undefined,
          client: Boolean(opts.client),
          path: typeof opts.path === "string" ? opts.path : undefined,
          dryRun: Boolean(opts.dryRun),
          verbose: Boolean(opts.verbose) || globalVerbose,
          cwd: typeof opts.cwd === "string" ? opts.cwd : undefined,
        },
      };
    });

  program
    .command("doctor")
    .description("Read-only project health diagnostics")
    .option("--json", "Emit machine-readable JSON", false)
    .option("--cwd <path>", "Project directory (defaults to walking up from cwd)")
    .option("--verbose", "Enable detailed diagnostic output", false)
    .action((opts: Record<string, unknown>, command: Command) => {
      const globalVerbose = Boolean(command.parent?.opts<{ verbose?: boolean }>().verbose);
      selected = {
        kind: "doctor",
        flags: {
          json: Boolean(opts.json),
          verbose: Boolean(opts.verbose) || globalVerbose,
          cwd: typeof opts.cwd === "string" ? opts.cwd : undefined,
        },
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
    if (error instanceof CliError) throw error;
    throw error;
  }

  if (selected === undefined) {
    return { kind: "help", output: program.helpInformation() };
  }
  return selected;
}
