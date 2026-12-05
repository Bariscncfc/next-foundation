import type { ComposeProjectResult, ResolveProfileResult } from "@next-foundation/generator-core";

import type { GenerationRequest } from "./types.js";

/** Human-readable summary of the resolved generation request (confirmation + dry-run). */
export function formatConfigurationSummary(
  request: GenerationRequest,
  composition?: ComposeProjectResult,
): string {
  const lines: string[] = [
    `Project:          ${request.projectName}`,
    `Directory:        ${request.targetDirectory}`,
    `Profile:          ${request.profile}`,
    `Package manager:  ${request.packageManager}`,
    `Init Git:         ${request.initGit ? "yes" : "no"}`,
    `Skip install:     ${request.skipInstall ? "yes" : "no"}`,
    `Dry run:          ${request.dryRun ? "yes" : "no"}`,
  ];

  if (request.features.length > 0) {
    lines.push(`Feature includes: ${request.features.join(", ")}`);
  }

  lines.push("", "Modules (install order):");
  for (const id of request.resolution.installOrder) {
    lines.push(`  + ${id}`);
  }

  if (composition !== undefined) {
    const deps = dependencyNames(composition.packageJson, "dependencies");
    const devDeps = dependencyNames(composition.packageJson, "devDependencies");
    if (deps.length > 0) {
      lines.push("", "package.json dependencies:");
      for (const name of deps) lines.push(`  + ${name}`);
    }
    if (devDeps.length > 0) {
      lines.push("", "package.json devDependencies:");
      for (const name of devDeps) lines.push(`  + ${name}`);
    }
    if (composition.stagedFiles.length > 0) {
      lines.push("", `Module files to create (${composition.stagedFiles.length}):`);
      for (const file of composition.stagedFiles.slice(0, 40)) {
        lines.push(`  + ${file}`);
      }
      if (composition.stagedFiles.length > 40) {
        lines.push(`  … and ${composition.stagedFiles.length - 40} more`);
      }
    }
  } else {
    lines.push("", formatResolutionDetails(request.resolution));
  }

  return lines.join("\n");
}

function formatResolutionDetails(resolution: ResolveProfileResult): string {
  const lines = [
    `Profile modules:  ${resolution.profileModules.join(", ") || "(none)"}`,
    `Requested set:    ${resolution.requested.join(", ") || "(none)"}`,
  ];
  return lines.join("\n");
}

function dependencyNames(
  packageJson: Record<string, unknown>,
  field: "dependencies" | "devDependencies",
): string[] {
  const value = packageJson[field];
  if (value === null || typeof value !== "object") return [];
  return Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
