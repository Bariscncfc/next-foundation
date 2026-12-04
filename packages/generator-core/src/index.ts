/**
 * Public entry point of the Next Foundation generation engine.
 *
 * P16 delivers manifest validation, the dependency catalog, deterministic
 * module resolution (DAG / cycles / conflicts), and thin file staging.
 * Full configuration merging and provider synthesis are P18.
 */

export const GENERATOR_CORE_PACKAGE_NAME = "@next-foundation/generator-core";

export {
  type CatalogPackageName,
  catalogVersion,
  DEPENDENCY_CATALOG,
  isCatalogPackage,
} from "./dependency-catalog.js";
export {
  assertCatalogReferences,
  type LoadedModuleCatalog,
  loadModuleCatalog,
} from "./load-catalog.js";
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
export {
  ModuleResolutionError,
  resolveModules,
  type ResolveModulesInput,
  type ResolveModulesResult,
} from "./resolve.js";
export {
  mergePackageJsonFromModules,
  type StagedFile,
  stageModuleFiles,
  type StageModulesOptions,
  writeJson,
} from "./stage-files.js";
