// P6 HTTP client hooks that record latency, failures, and timeouts. Environment-neutral so both
// `serverApi` and `clientApi` can attach them. URLs are redacted by the logger on the server and
// stripped to origin+pathname on the client.
import type {
  AfterResponseContext,
  BeforeRequestContext,
  ErrorContext,
  HttpHooks,
  RetryContext,
} from "@/lib/api/types";
import { redactUrl } from "@/lib/errors/redaction";

import type { Logger } from "./logger.ts";

export interface ApiMonitoringHooksOptions {
  readonly getLogger: () => Logger;
  readonly isEnabled: () => boolean;
  /** When true, URLs are passed through `redactUrl` before logging. Default true. */
  readonly redactUrls?: boolean;
}

const startedAt = new WeakMap<object, number>();

function pathOnly(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "invalid-url";
  }
}

function safeUrl(url: string, redact: boolean): string {
  return redact ? redactUrl(url) : pathOnly(url);
}

/**
 * Builds observation-only hooks for `createHttpClient`. Must not throw: a logging failure must never
 * break networking.
 */
export function createApiMonitoringHooks(options: ApiMonitoringHooksOptions): HttpHooks {
  const redact = options.redactUrls !== false;

  return {
    beforeRequest: [
      (context: BeforeRequestContext) => {
        if (!options.isEnabled()) return;
        startedAt.set(context.signal, performance.now());
      },
    ],
    afterResponse: [
      (context: AfterResponseContext) => {
        if (!options.isEnabled()) return;
        const start = startedAt.get(context.signal);
        startedAt.delete(context.signal);
        const durationMs = start === undefined ? undefined : Math.round(performance.now() - start);
        options.getLogger().info("api.request", {
          event: "api.request",
          method: context.method,
          url: safeUrl(context.url, redact),
          status: context.response.status,
          attempt: context.attempt,
          ...(durationMs === undefined ? {} : { durationMs }),
          ok: context.response.ok,
        });
      },
    ],
    beforeRetry: [
      (context: RetryContext) => {
        if (!options.isEnabled()) return;
        options.getLogger().info("api.retry", {
          event: "api.retry",
          method: context.method,
          url: safeUrl(context.url, redact),
          attempt: context.attempt,
          nextAttempt: context.nextAttempt,
          delayMs: context.delayMs,
          kind: context.error.kind,
        });
      },
    ],
    onError: [
      (context: ErrorContext) => {
        if (!options.isEnabled()) return;
        const start = startedAt.get(context.signal);
        startedAt.delete(context.signal);
        const durationMs = start === undefined ? undefined : Math.round(performance.now() - start);
        const { error } = context;
        options.getLogger().warn("api.failure", {
          event: "api.failure",
          method: context.method,
          url: safeUrl(context.url, redact),
          kind: error.kind,
          status: error.status,
          attempt: context.attempt,
          ...(durationMs === undefined ? {} : { durationMs }),
          ...(error.requestId === undefined ? {} : { upstreamRequestId: error.requestId }),
          timeout: error.kind === "timeout",
        });
      },
    ],
  };
}
