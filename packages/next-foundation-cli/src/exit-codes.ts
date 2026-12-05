/** Standardized CLI exit codes (see docs/architecture/cli-architecture.md). */
export const EXIT = {
  SUCCESS: 0,
  INTERNAL: 1,
  VALIDATION: 2,
  FS_SAFETY: 3,
  EXTERNAL: 4,
  CANCEL: 130,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export class CliError extends Error {
  readonly exitCode: ExitCode;
  readonly causeError?: unknown;

  constructor(message: string, exitCode: ExitCode, causeError?: unknown) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.causeError = causeError;
  }
}
