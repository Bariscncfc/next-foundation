// Installs the Git hooks in .husky/ during `npm|pnpm|yarn install` (the `prepare` lifecycle).
//
// Git hooks are a local convenience, so this script must never fail an installation.
// It skips quietly when hooks are disabled (HUSKY=0), when running in CI, when the project is
// not a Git repository yet, when Git is unavailable, or when husky is not installed
// (for example `npm install --omit=dev`). Run `npm run prepare` after `git init` to enable hooks.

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
