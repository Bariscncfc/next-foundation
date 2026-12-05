// No-op shutdown registration. Overwritten by `instrumentation.shutdown.docker.ts` when the
// `docker` module is selected (`condition: "has:docker"`, `overwritePolicy: "prompt"`).

export function registerDockerShutdown(
  _log: (message: string, attributes?: Readonly<Record<string, unknown>>) => void,
): void {
  // docker module not installed
}
