import type { PackageManager } from "@next-foundation/generator-core";

export type { PackageManager };

export type ParsedGlobalFlags = {
  verbose: boolean;
};

export type ParsedAddFlags = {
  modules: string[];
  yes: boolean;
  dryRun: boolean;
  skipInstall: boolean;
  packageManager?: PackageManager;
  verbose: boolean;
  cwd?: string;
};

export type ParsedListFlags = {
  verbose: boolean;
  cwd?: string;
};
