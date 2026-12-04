import "server-only";

import { serverLogger } from "@/lib/monitoring/logger.server";

let registered = false;

/**
 * Logs container orchestration stop signals. Next.js standalone/`next start` already closes the
 * HTTP server on SIGTERM/SIGINT; this only makes the signal visible in structured logs. Does not
 * call `process.exit` so the framework's own shutdown path remains the owner.
 */
export function registerGracefulShutdown(): void {
  if (registered) return;
  registered = true;

  const onSignal = (signal: NodeJS.Signals): void => {
    serverLogger.info("Received process signal; draining HTTP server", { signal });
  };

  process.once("SIGTERM", () => onSignal("SIGTERM"));
  process.once("SIGINT", () => onSignal("SIGINT"));
}
