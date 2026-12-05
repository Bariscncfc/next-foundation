import type { ModuleAddPlan } from "@next-foundation/generator-core";

/** Human-readable summary for confirmation and --dry-run. */
export function formatAddPlanSummary(
  plan: ModuleAddPlan,
  options: {
    packageManager: string;
    skipInstall: boolean;
    dryRun: boolean;
  },
): string {
  const lines: string[] = [
    `Project:          ${plan.projectRoot}`,
    `Package manager:  ${options.packageManager}`,
    `Skip install:     ${options.skipInstall ? "yes" : "no"}`,
    `Dry run:          ${options.dryRun ? "yes" : "no"}`,
    "",
    `Installed modules (${plan.installedModules.length}):`,
  ];

  if (plan.installedModules.length === 0) {
    lines.push("  (none)");
  } else {
    for (const id of plan.installedModules) lines.push(`  • ${id}`);
  }

  lines.push("", `Available modules (${plan.availableModules.length}):`);
  if (plan.availableModules.length === 0) {
    lines.push("  (none)");
  } else {
    for (const id of plan.availableModules) lines.push(`  • ${id}`);
  }

  if (plan.idempotent) {
    lines.push("", "No changes required — requested modules are already installed.");
    return lines.join("\n");
  }

  lines.push("", "Modules to add (install order):");
  for (const id of plan.modulesToAdd) {
    const tag = plan.transitiveAdds.includes(id) ? " (transitive)" : "";
    lines.push(`  + ${id}${tag}`);
  }

  if (plan.alreadySatisfied.length > 0) {
    lines.push("", "Already installed (skipped):");
    for (const id of plan.alreadySatisfied) lines.push(`  = ${id}`);
  }

  const creates = plan.changes.filter((change) => change.kind === "create");
  const updates = plan.changes.filter((change) => change.kind === "update");
  if (creates.length > 0) {
    lines.push("", `Files to create (${creates.length}):`);
    for (const change of creates.slice(0, 40)) lines.push(`  + ${change.path}`);
    if (creates.length > 40) lines.push(`  … and ${creates.length - 40} more`);
  }
  if (updates.length > 0) {
    lines.push("", `Files to update (${updates.length}):`);
    for (const change of updates.slice(0, 40)) lines.push(`  ~ ${change.path}`);
    if (updates.length > 40) lines.push(`  … and ${updates.length - 40} more`);
  }

  if (plan.dependencyAdds.length > 0) {
    lines.push("", "package.json dependencies:");
    for (const name of plan.dependencyAdds) lines.push(`  + ${name}`);
  }
  if (plan.devDependencyAdds.length > 0) {
    lines.push("", "package.json devDependencies:");
    for (const name of plan.devDependencyAdds) lines.push(`  + ${name}`);
  }

  if (plan.conflicts.length > 0) {
    lines.push("", "Conflicts:");
    for (const conflict of plan.conflicts) lines.push(`  ! ${conflict.message}`);
  }

  return lines.join("\n");
}

export function formatListSummary(
  plan: Pick<ModuleAddPlan, "installedModules" | "availableModules" | "projectRoot">,
): string {
  const lines: string[] = [
    `Project: ${plan.projectRoot}`,
    "",
    `Installed (${plan.installedModules.length}):`,
  ];
  if (plan.installedModules.length === 0) lines.push("  (none)");
  else for (const id of plan.installedModules) lines.push(`  • ${id}`);

  lines.push("", `Available (${plan.availableModules.length}):`);
  if (plan.availableModules.length === 0) lines.push("  (none)");
  else for (const id of plan.availableModules) lines.push(`  • ${id}`);

  return lines.join("\n");
}
