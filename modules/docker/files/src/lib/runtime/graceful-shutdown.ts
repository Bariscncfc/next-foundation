import "server-only";

let registered = false;

/**
 * Logs container orchestration stop signals. Next.js standalone/`next start` already closes the
 * HTTP server on SIGTERM/SIGINT; this only makes the signal visible. Does not call `process.exit`
 * so the framework's own shutdown path remains the owner.
 *
 * Intentionally dependency-free (no monitoring import) so the `docker` module does not require
 * `monitoring`. Structured logging can wrap this from instrumentation when monitoring is selected.
 */
export function registerGracefulShutdown(
  log: (message: string, attributes?: Record<string, string>) => void = (message, attributes) => {
    console.info(message, attributes ?? {});
  },
): void {
  if (registered) return;
  registered = true;

  const onSignal = (signal: NodeJS.Signals): void => {
    log("Received process signal; draining HTTP server", { signal });
  };

  process.once("SIGTERM", () => onSignal("SIGTERM"));
  process.once("SIGINT", () => onSignal("SIGINT"));
}
