// Ambient types for the optional `@sentry/nextjs` peer. The package is not installed by default;
// `src/lib/monitoring/sentry.ts` loads it dynamically when `SENTRY_DSN` is set.
declare module "@sentry/nextjs" {
  export function init(options: Record<string, unknown>): void;
  export function captureException(error: unknown, hint?: Record<string, unknown>): void;
  export function isInitialized(): boolean;
}
