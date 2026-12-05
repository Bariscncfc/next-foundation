import { existsSync, lstatSync, readdirSync } from "node:fs";
import path from "node:path";

import { CliError, EXIT } from "./exit-codes.js";

const PROJECT_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;
const WINDOWS_RESERVED = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

/**
 * Validate a project / package directory name (npm-compatible identifier without scope).
 */
export function assertValidProjectName(name: string): void {
  if (name.length === 0 || name.length > 214) {
    throw new CliError(
      `Invalid project name "${name}". Use 1–214 characters matching [a-z0-9._-].`,
      EXIT.VALIDATION,
    );
  }
  if (name === "." || name === "..") {
    throw new CliError(
      `Invalid project name "${name}". Choose a concrete directory name, or pass "." only as the target path when the current directory is empty.`,
      EXIT.VALIDATION,
    );
  }
  if (!PROJECT_NAME_PATTERN.test(name)) {
    throw new CliError(
      `Invalid project name "${name}". Use lowercase letters, digits, dots, underscores, or hyphens (must start and end with alphanumeric).`,
      EXIT.VALIDATION,
    );
  }
  if (WINDOWS_RESERVED.has(name.toLowerCase())) {
    throw new CliError(
      `Invalid project name "${name}". "${name}" is a reserved Windows filename.`,
      EXIT.VALIDATION,
    );
  }
}

export type ResolvedTarget = {
  /** Absolute destination directory. */
  targetDirectory: string;
  /** Basename used as the generated package name. */
  projectName: string;
};

/**
 * Resolve and validate the target directory. Rejects non-empty destinations (exit 3).
 */
export function resolveTargetDirectory(
  directoryInput: string,
  cwd: string = process.cwd(),
): ResolvedTarget {
  const trimmed = directoryInput.trim();
  if (trimmed.length === 0) {
    throw new CliError(
      "Project directory is required. Pass a path argument or run interactively in a TTY.",
      EXIT.VALIDATION,
    );
  }

  if (trimmed.includes("\0")) {
    throw new CliError("Target directory must not contain null bytes.", EXIT.VALIDATION);
  }

  const absolute = path.resolve(cwd, trimmed);
  const projectName = path.basename(absolute);
  assertValidProjectName(projectName);

  if (!existsSync(absolute)) {
    return { targetDirectory: absolute, projectName };
  }

  let stats;
  try {
    stats = lstatSync(absolute);
  } catch (error) {
    throw new CliError(
      `Cannot access target directory "${absolute}": ${error instanceof Error ? error.message : String(error)}`,
      EXIT.FS_SAFETY,
      error,
    );
  }

  if (!stats.isDirectory()) {
    throw new CliError(
      `Target path "${absolute}" exists and is not a directory. Choose a new path.`,
      EXIT.FS_SAFETY,
    );
  }

  const entries = readdirSync(absolute);
  if (entries.length > 0) {
    throw new CliError(
      `Target directory "${absolute}" already exists and is not empty. Choose a new directory name or empty the directory first.`,
      EXIT.FS_SAFETY,
    );
  }

  return { targetDirectory: absolute, projectName };
}
