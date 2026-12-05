import type { PackageManager, SchematicId } from "@next-foundation/generator-core";

export type { PackageManager, SchematicId };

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

export type ParsedGenerateFlags = {
  schematic: SchematicId;
  name: string;
  feature?: string;
  client: boolean;
  path?: string;
  dryRun: boolean;
  verbose: boolean;
  cwd?: string;
};

export type ParsedDoctorFlags = {
  json: boolean;
  verbose: boolean;
  cwd?: string;
};
