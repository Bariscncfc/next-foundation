import { readdirSync, renameSync } from "node:fs";
import path from "node:path";

/**
 * Restore `_gitignore` → `.gitignore` after unpacking bundled assets (ADR-0009).
 * Safe to call on monorepo sources that already use `.gitignore`.
 */
export function restorePackedGitignoreNames(root: string): void {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) {
      restorePackedGitignoreNames(absolute);
      continue;
    }
    if (entry.isFile() && entry.name === "_gitignore") {
      renameSync(absolute, path.join(root, ".gitignore"));
    }
  }
}
