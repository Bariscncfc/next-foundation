/**
 * Interactive prompts are allowed only on a real TTY outside CI.
 * Non-TTY / CI must never hang waiting for stdin.
 */
export function canUseInteractivePrompts(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.CI === "true" || env.CI === "1") return false;
  return Boolean(process.stdout.isTTY && process.stdin.isTTY);
}
