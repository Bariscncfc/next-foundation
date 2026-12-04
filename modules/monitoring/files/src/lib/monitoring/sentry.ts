// Optional Sentry adapter. `@sentry/nextjs` is never a required dependency: when the package is
// missing or `SENTRY_DSN` is unset, reporting is a no-op. Keeps the client bundle free of Sentry.
import type { LogFields } from "./logger.ts";

export interface ErrorReporter {
  readonly captureException: (error: unknown, context?: LogFields) => void;
}

const noopReporter: ErrorReporter = {
  captureException: () => undefined,
};

let reporter: ErrorReporter | undefined;
let loading: Promise<ErrorReporter> | undefined;

/**
 * Lazily loads `@sentry/nextjs` when a DSN is configured. Returns a no-op reporter otherwise.
 * Safe to call repeatedly; initialization runs at most once.
 */
export async function getErrorReporter(options: {
  readonly enabled: boolean;
  readonly dsn: string | undefined;
  readonly environment?: string;
  readonly serviceName: string;
}): Promise<ErrorReporter> {
  if (!options.enabled || options.dsn === undefined || options.dsn.trim() === "") {
    return noopReporter;
  }
  if (reporter !== undefined) return reporter;
  if (loading !== undefined) return loading;

  loading = (async () => {
    try {
      // Optional peer: generated apps install `@sentry/nextjs` only when they want Sentry.
      const sentry = (await import("@sentry/nextjs")) as {
        init?: (options: Record<string, unknown>) => void;
        captureException?: (error: unknown, hint?: Record<string, unknown>) => void;
        isInitialized?: () => boolean;
      };
      if (typeof sentry.init === "function" && sentry.isInitialized?.() !== true) {
        sentry.init({
          dsn: options.dsn,
          environment: options.environment,
          release: undefined,
          tracesSampleRate: 0,
          sendDefaultPii: false,
          initialScope: { tags: { service: options.serviceName } },
        });
      }
      const capture = sentry.captureException?.bind(sentry);
      reporter = {
        captureException: (error, context) => {
          capture?.(error, context === undefined ? undefined : { extra: context });
        },
      };
      return reporter;
    } catch {
      reporter = noopReporter;
      return reporter;
    }
  })();

  return loading;
}

export function getNoopErrorReporter(): ErrorReporter {
  return noopReporter;
}
