// Installs the monorepo Git hooks in .husky/ during `pnpm install` (the root `prepare` lifecycle).
//
// Git hooks are a local convenience, so this script must never fail an installation.
// It skips quietly when hooks are disabled (HUSKY=0), when running in CI, when the checkout is
// not a Git repository, when Git is unavailable, or when husky is not installed.
// Hooks are never the only quality gate: CI runs every check independently.

if (process.env.HUSKY === "0" || process.env.CI) {
  process.exit(0);
}

try {
  const { default: husky } = await import("husky");
  const reason = husky();
  if (reason) {
    console.log(`Git hooks not installed: ${reason.trim()}`);
  }
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  console.log(`Git hooks not installed: ${reason}`);
}
