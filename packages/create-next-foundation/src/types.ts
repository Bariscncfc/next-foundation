import type { ProfileId, ResolveProfileResult } from "@next-foundation/generator-core";

export const PACKAGE_MANAGERS = ["pnpm", "npm", "yarn", "bun"] as const;

export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** Absolute asset roots used until P20 bundles versioned templates into the package. */
export type AssetRoots = {
  repoRoot: string;
  modulesRoot: string;
  profilesRoot: string;
  baseRoot: string;
};

/**
 * Fully resolved greenfield creation plan handed to P20 for filesystem generation,
 * dependency installation, and optional git initialization.
 */
export type GenerationRequest = {
  projectName: string;
  /** Absolute target directory. */
  targetDirectory: string;
  profile: ProfileId;
  /** Explicit `--features` / interactive includes (profile defaults excluded). */
  features: string[];
  packageManager: PackageManager;
  skipInstall: boolean;
  skipGit: boolean;
  dryRun: boolean;
  initGit: boolean;
  verbose: boolean;
  assets: AssetRoots;
  /** Profile + override resolution from generator-core. */
  resolution: ResolveProfileResult;
};

/** Normalized CLI inputs before interactive prompts fill gaps. */
export type ParsedCreateFlags = {
  directory?: string;
  template?: ProfileId;
  /** Present only when `--features` was passed on the command line. */
  features?: string[];
  packageManager?: PackageManager;
  yes: boolean;
  dryRun: boolean;
  skipInstall: boolean;
  skipGit: boolean;
  verbose: boolean;
};

export type ResolvedSelections = {
  directory: string;
  projectName: string;
  profile: ProfileId;
  features: string[];
  packageManager: PackageManager;
  initGit: boolean;
};
