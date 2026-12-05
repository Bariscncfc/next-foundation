import { applyGenerate, CodegenError, type SchematicId } from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";
import { resolveProjectManifest } from "./project.js";
import type { ParsedGenerateFlags } from "./types.js";

export type RunGenerateResult = {
  exitCode: typeof EXIT.SUCCESS;
  written: string[];
};

function mapCodegenError(error: unknown): never {
  if (error instanceof CodegenError) {
    const exit =
      error.code === "collision" || error.code === "unsafe-path" ? EXIT.FS_SAFETY : EXIT.VALIDATION;
    throw new CliError(error.message, exit, error);
  }
  throw error;
}

export function formatGeneratePlanSummary(input: {
  schematic: SchematicId;
  name: string;
  files: readonly string[];
  notes: readonly string[];
  dryRun: boolean;
}): string {
  const lines = [
    `Generate ${input.schematic} "${input.name}"`,
    "",
    "Files:",
    ...input.files.map((file) => `  + ${file}`),
  ];
  if (input.notes.length > 0) {
    lines.push("", "Notes:");
    for (const note of input.notes) lines.push(`  - ${note}`);
  }
  if (input.dryRun) {
    lines.push("", "Dry run — no files will be written.");
  }
  return lines.join("\n");
}

export function runGenerateCommand(
  flags: ParsedGenerateFlags,
  io: {
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
  } = {},
): RunGenerateResult {
  const stdout = io.stdout ?? process.stdout;
  const manifest = resolveProjectManifest(flags.cwd);

  let result;
  try {
    result = applyGenerate({
      projectRoot: manifest.projectRoot,
      schematic: flags.schematic,
      name: flags.name,
      modules: manifest.data.modules,
      feature: flags.feature,
      client: flags.client,
      path: flags.path,
      dryRun: flags.dryRun,
    });
  } catch (error) {
    mapCodegenError(error);
  }

  const summary = formatGeneratePlanSummary({
    schematic: flags.schematic,
    name: flags.name,
    files: result.plan.files.map((file) => file.path),
    notes: result.plan.notes,
    dryRun: flags.dryRun,
  });
  stdout.write(`${summary}\n`);
  if (flags.dryRun) {
    stdout.write("\nDry run complete — no files written.\n");
  } else {
    stdout.write(`\nCreated ${result.written.length} file(s).\n`);
  }

  return { exitCode: EXIT.SUCCESS, written: result.written };
}
