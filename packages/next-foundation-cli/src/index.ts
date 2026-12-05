/**
 * Public library surface for next-foundation-cli (tests + programmatic use).
 * The user-facing binary remains `dist/cli.js`.
 */

export { runAddCommand, type RunAddResult } from "./add.js";
export { type AssetRoots, resolveAssetRoots } from "./assets.js";
export { CliError, EXIT, type ExitCode } from "./exit-codes.js";
export { canUseInteractivePrompts } from "./interactive.js";
export {
  detectInvokingPackageManager,
  isPackageManager,
  PACKAGE_MANAGERS,
  resolvePackageManager,
} from "./package-manager.js";
export { type ParseArgsResult, parseDevCliArgs } from "./parse-args.js";
export { formatAddPlanSummary, formatListSummary } from "./plan.js";
export { resolveProjectManifest } from "./project.js";
export { runDevCli, type RunDevCliResult } from "./run.js";
export type { PackageManager, ParsedAddFlags, ParsedListFlags } from "./types.js";
export { readPackageVersion } from "./version.js";
