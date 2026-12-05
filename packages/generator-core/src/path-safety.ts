import path from "node:path";

/**
 * Resolve a POSIX-relative project path under `targetRoot`, rejecting traversal,
 * absolute paths, and null bytes.
 */
export function assertSafeProjectPath(targetRoot: string, relativeTarget: string): string {
  if (relativeTarget.includes("\0") || path.isAbsolute(relativeTarget)) {
    throw new Error(`Refusing unsafe project path: ${relativeTarget}`);
  }
  if (relativeTarget.includes("\\")) {
    throw new Error(`Refusing non-POSIX project path: ${relativeTarget}`);
  }
  const resolvedRoot = path.resolve(targetRoot);
  const resolved = path.resolve(targetRoot, relativeTarget);
  const relative = path.relative(resolvedRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Project path escapes root: ${relativeTarget}`);
  }
  return resolved;
}

/** Normalize an absolute path to a POSIX path relative to `targetRoot`. */
export function toPosixProjectPath(targetRoot: string, absolutePath: string): string {
  return path.relative(path.resolve(targetRoot), absolutePath).split(path.sep).join("/");
}
