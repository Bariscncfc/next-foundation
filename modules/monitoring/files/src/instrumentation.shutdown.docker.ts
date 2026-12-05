import { registerGracefulShutdown } from "@/lib/runtime/graceful-shutdown";

/** Registers SIGTERM/SIGINT logging when the docker module is composed in. */
export function registerDockerShutdown(
  log: (message: string, attributes?: Readonly<Record<string, unknown>>) => void,
): void {
  registerGracefulShutdown(log);
}
