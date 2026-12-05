/**
 * Public library surface for create-next-foundation (tests + programmatic use).
 * The user-facing binary remains `dist/cli.js`.
 */

export { resolveAssetRoots } from "./assets.js";
export { CliError, EXIT, type ExitCode } from "./exit-codes.js";
export {
  assertProfileId,
  assertSelectableFeatures,
  parseFeaturesList,
  selectableAddonModuleIds,
} from "./features.js";
export { formatNextSteps, generateProject, type GenerateProjectResult } from "./generate.js";
export { initGitRepository } from "./git.js";
export { canUseInteractivePrompts } from "./interactive.js";
export { detectPackageManager, isPackageManager } from "./package-manager.js";
export { type ParseArgsResult, parseCreateArgs } from "./parse-args.js";
export { formatConfigurationSummary } from "./plan.js";
export { runCreateCli, type RunCreateCliResult } from "./run.js";
export { assertValidProjectName, resolveTargetDirectory } from "./target.js";
export {
  type AssetRoots,
  type GenerationRequest,
  PACKAGE_MANAGERS,
  type PackageManager,
  type ParsedCreateFlags,
  type ResolvedSelections,
} from "./types.js";
