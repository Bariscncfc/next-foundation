import { createHash } from "node:crypto";

export type FoundationFileRecord = {
  path: string;
  sha256: string;
};

export type NextFoundationJson = {
  version: string;
  profile: string | null;
  modules: string[];
  /** Package manager selected at create time (optional for older fixtures). */
  packageManager?: string;
  createdAt: string;
  files: FoundationFileRecord[];
};

export function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

export function buildNextFoundationJson(input: {
  version: string;
  profile: string | null;
  modules: readonly string[];
  files: ReadonlyArray<{ path: string; content: string | Buffer }>;
  /** Fixed timestamp for deterministic tests; defaults to ISO now. */
  createdAt?: string;
  packageManager?: string;
}): NextFoundationJson {
  const files = input.files
    .map((file) => ({
      path: file.path,
      sha256: sha256Hex(file.content),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return {
    version: input.version,
    profile: input.profile,
    modules: [...input.modules].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    ...(input.packageManager !== undefined ? { packageManager: input.packageManager } : {}),
    createdAt: input.createdAt ?? new Date().toISOString(),
    files,
  };
}

/**
 * Serialize `next-foundation.json` with Prettier-compatible layout: 2-space indent and short
 * string-only arrays collapsed onto one line (matches `prettier --write` for this file).
 */
export function stringifyNextFoundationJson(value: NextFoundationJson): string {
  const text = JSON.stringify(value, null, 2).replace(/\[(?:\n\s*"[^"\n]*",?\s*)+\]/g, (match) => {
    const items = [...match.matchAll(/"((?:\\.|[^"\\])*)"/g)].map((entry) => `"${entry[1]}"`);
    const collapsed = `[${items.join(", ")}]`;
    return collapsed.length <= 100 ? collapsed : match;
  });
  return `${text}\n`;
}
