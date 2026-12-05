import { type DoctorReport, loadModuleCatalog, runDoctor } from "@next-foundation/generator-core";

import { resolveAssetRoots } from "./assets.js";
import { EXIT } from "./exit-codes.js";
import { resolveProjectManifest } from "./project.js";
import type { ParsedDoctorFlags } from "./types.js";
import { readPackageVersion } from "./version.js";

export type RunDoctorResult = {
  exitCode: typeof EXIT.SUCCESS | typeof EXIT.VALIDATION;
  report: DoctorReport;
};

export function formatDoctorReport(report: DoctorReport): string {
  const lines = [
    `Doctor — ${report.projectRoot}`,
    `Status: ${report.ok ? "healthy" : "issues found"} (${report.errorCount} error(s), ${report.warningCount} warning(s))`,
    "",
  ];
  for (const diagnostic of report.diagnostics) {
    const location = diagnostic.path ? ` [${diagnostic.path}]` : "";
    lines.push(`[${diagnostic.severity}] ${diagnostic.id}${location}`);
    lines.push(`  ${diagnostic.message}`);
    if (diagnostic.hint) lines.push(`  Fix: ${diagnostic.hint}`);
  }
  return lines.join("\n");
}

export function runDoctorCommand(
  flags: ParsedDoctorFlags,
  io: {
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
  } = {},
): RunDoctorResult {
  const stdout = io.stdout ?? process.stdout;
  const assets = resolveAssetRoots();
  const catalog = loadModuleCatalog(assets.modulesRoot);
  const manifest = resolveProjectManifest(flags.cwd);
  const report = runDoctor({
    projectRoot: manifest.projectRoot,
    manifest,
    catalog,
    cliVersion: readPackageVersion(),
  });

  if (flags.json) {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    stdout.write(`${formatDoctorReport(report)}\n`);
  }

  return {
    exitCode: report.ok ? EXIT.SUCCESS : EXIT.VALIDATION,
    report,
  };
}
