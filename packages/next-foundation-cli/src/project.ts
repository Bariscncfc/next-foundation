import path from "node:path";

import {
  findProjectRoot,
  type LoadedProjectManifest,
  loadProjectManifest,
  ProjectManifestError,
} from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";

export function resolveProjectManifest(cwdFlag?: string): LoadedProjectManifest {
  const startDir = cwdFlag !== undefined ? path.resolve(cwdFlag) : process.cwd();
  const root = findProjectRoot(startDir);
  if (root === null) {
    throw new CliError(
      `No next-foundation.json found from "${startDir}". Run this command inside a Next Foundation project (or pass --cwd).`,
      EXIT.VALIDATION,
    );
  }
  try {
    return loadProjectManifest(root);
  } catch (error) {
    if (error instanceof ProjectManifestError) {
      throw new CliError(error.message, EXIT.VALIDATION, error);
    }
    throw error;
  }
}
