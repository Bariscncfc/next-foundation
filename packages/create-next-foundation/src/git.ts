import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

import { CliError, EXIT } from "./exit-codes.js";

/**
 * Initialize a new Git repository in `cwd` using argv spawn (no shell).
 * Does not delete or modify existing files beyond creating `.git/`.
 */
export async function initGitRepository(cwd: string, signal?: AbortSignal): Promise<void> {
  if (existsSync(path.join(cwd, ".git"))) {
    return;
  }

  // Empty template avoids copying sample hooks (more portable; fewer permission failures).
  const result = await runGit(["init", "--template="], cwd, signal);
  if (result.code !== 0) {
    throw new CliError(
      `git init failed in "${cwd}"${result.stderr ? `: ${result.stderr.trim()}` : "."} Install Git or re-run with --skip-git.`,
      EXIT.EXTERNAL,
    );
  }
}

function runGit(
  args: readonly string[],
  cwd: string,
  signal?: AbortSignal,
): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new CliError("Cancelled.", EXIT.CANCEL));
      return;
    }

    const command = process.platform === "win32" ? "git.exe" : "git";
    const child = spawn(command, [...args], {
      cwd,
      shell: false,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (error) => {
      signal?.removeEventListener("abort", onAbort);
      const message =
        error instanceof Error &&
        "code" in error &&
        (error as NodeJS.ErrnoException).code === "ENOENT"
          ? `Git was not found on PATH. Install Git or re-run with --skip-git.`
          : `Failed to run git: ${error instanceof Error ? error.message : String(error)}`;
      reject(new CliError(message, EXIT.EXTERNAL, error));
    });

    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) {
        reject(new CliError("Cancelled.", EXIT.CANCEL));
        return;
      }
      resolve({ code, stderr });
    });
  });
}
