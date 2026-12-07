/**
 * Public entry point of the Next Foundation generation engine.
 *
 * P16: manifest validation, dependency catalog, DAG resolution, thin file staging.
 * P17: declarative project profiles and profile-plus-override resolution.
 * P18: deterministic template composition, config merging, and validation.
 * P20: bundled assets, package-manager adapters.
 * P21: incremental module add with managed-file protection and rollback.
 * P22: day-2 code generators and read-only doctor diagnostics.
 */

export const GENERATOR_CORE_PACKAGE_NAME = "@next-foundation/generator-core";

export {
  applyModuleAdd,
  type ApplyModuleAddInput,
  type ApplyModuleAddResult,
  type FileConflict,
  listAvailableModules,
  ModuleAddError,
  type ModuleAddPlan,
  planModuleAdd,
  type PlanModuleAddInput,
  type PlannedChange,
} from "./add-modules.js";
export { type BundledAssetRoots, resolveBundledAssetRoots } from "./assets.js";
export { applyGenerate, planGenerate } from "./codegen/generate.js";
export {
  type ApplyGenerateInput,
  type ApplyGenerateResult,
  CodegenError,
  type GeneratePlan,
  isSchematicId,
  type PlanGenerateInput,
  type PlannedGeneratedFile,
  SCHEMATIC_IDS,
  type SchematicId,
} from "./codegen/types.js";
export {
  composeProject,
  type ComposeProjectInput,
  type ComposeProjectResult,
  CompositionError,
  reconcileAuthLoginRoutes,
} from "./compose.js";
export {
  type CatalogPackageName,
  catalogVersion,
  DEPENDENCY_CATALOG,
  isCatalogPackage,
} from "./dependency-catalog.js";
export {
  type DoctorDiagnostic,
  type DoctorReport,
  type DoctorSeverity,
  findCrossFeatureImports,
  listEnvExampleKeys,
  runDoctor,
  type RunDoctorInput,
} from "./doctor.js";
export {
  buildNextFoundationJson,
  type FoundationFileRecord,
  type NextFoundationJson,
  sha256Hex,
  stringifyNextFoundationJson,
} from "./emit-foundation-json.js";
export {
  assertCatalogReferences,
  type LoadedModuleCatalog,
  loadModuleCatalog,
} from "./load-catalog.js";
export {
  assertProfileModuleReferences,
  type LoadedProfileCatalog,
  loadProfileCatalog,
  PROFILE_IDS,
} from "./load-profiles.js";
export {
  type ConfigOperation,
  type IntegrationRequirement,
  integrationRequirementSchema,
  type ModuleEnvVar,
  type ModuleFileEntry,
  type ModuleManifest,
  moduleManifestSchema,
  parseModuleManifest,
  safeParseModuleManifest,
} from "./manifest.js";
export { type EnvMergeResult, mergeEnvFromModules } from "./merge-env.js";
export {
  assertCamelName,
  assertKebabSegment,
  assertPascalName,
  NamingError,
  normalizeHookName,
  stripSchemaSuffix,
  stripServiceSuffix,
  stripStoreSuffix,
  toCamelCase,
  toKebabCase,
  tokenizeIdentifier,
  toPascalCase,
} from "./naming.js";
export {
  getPackageManagerAdapter,
  type InstallDependencies,
  installDependencies,
  isPackageManager,
  PACKAGE_MANAGERS,
  type PackageManager,
  type PackageManagerAdapter,
  resolvePackageManagerSpawn,
  runPackageManager,
  type RunPackageManagerInput,
  type RunPackageManagerResult,
} from "./package-manager.js";
export { restorePackedGitignoreNames } from "./packed-gitignore.js";
export { toPosixProjectPath } from "./path-safety.js";
export { assertSafeProjectPath } from "./path-safety.js";
export {
  isNonSelectableModule,
  NON_SELECTABLE_MODULES,
  type NonSelectableModule,
  parseProfileManifest,
  type ProfileId,
  type ProfileIndexingDefault,
  type ProfileLayoutDefault,
  type ProfileManifest,
  profileManifestSchema,
  safeParseProfileManifest,
} from "./profile.js";
export {
  assertCompatibleFoundationVersion,
  detectProjectPackageManager,
  fileMatchesManagedHash,
  findProjectRoot,
  type LoadedProjectManifest,
  loadProjectManifest,
  nextFoundationJsonSchema,
  ProjectManifestError,
  serializeProjectManifest,
} from "./project-manifest.js";
export {
  ModuleResolutionError,
  resolveModules,
  type ResolveModulesInput,
  type ResolveModulesResult,
} from "./resolve.js";
export {
  ProfileResolutionError,
  resolveProfile,
  type ResolveProfileInput,
  type ResolveProfileResult,
} from "./resolve-profile.js";
export {
  mergePackageJsonFromModules,
  type StagedFile,
  stageModuleFiles,
  type StageModulesOptions,
  writeJson,
} from "./stage-files.js";
export { synthesizeNextConfig } from "./synthesize-next-config.js";
export { synthesizeAppProviders } from "./synthesize-providers.js";
export { synthesizeProxy } from "./synthesize-proxy.js";
export {
  collectCompositionIssues,
  type CompositionIssue,
  detectDependencyConflicts,
  detectFileCollisions,
  detectUnsupportedCombinations,
  type PlannedFile,
} from "./validate-composition.js";
