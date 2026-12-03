import "server-only";

import { serverEnv } from "@/config/env.server";
import { monitoringConfig } from "@/config/monitoring";
import { redact } from "@/lib/errors/redaction";

import { serverLogger } from "./logger.server.ts";
import { type ErrorReporter, getErrorReporter, getNoopErrorReporter } from "./sentry.ts";

const recentDigests = new Map<string, number>();
const DEDUPE_WINDOW_MS = 60_000;
const MAX_TRACKED = 200;

/** Clears the in-process dedupe window. For tests only. */
export function resetErrorReportDedupeForTests(): void {
  recentDigests.clear();
}

function remember(key: string): boolean {
  const now = Date.now();
  for (const [entry, seenAt] of recentDigests) {
    if (now - seenAt > DEDUPE_WINDOW_MS) recentDigests.delete(entry);
  }
  if (recentDigests.has(key)) return false;
  if (recentDigests.size >= MAX_TRACKED) {
    const oldest = recentDigests.keys().next().value;
    if (oldest !== undefined) recentDigests.delete(oldest);
  }
  recentDigests.set(key, now);
  return true;
}

function dedupeKey(error: unknown, requestId?: string): string {
  if (typeof error === "object" && error !== null) {
    const digest = "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
    if (digest !== undefined && /^[A-Za-z0-9_-]{1,64}$/.test(digest)) {
      return `digest:${digest}`;
    }
    if (error instanceof Error && error.name && error.message) {
      return `err:${error.name}:${error.message.slice(0, 120)}:${requestId ?? ""}`;
    }
  }
  return `unknown:${requestId ?? ""}:${String(error).slice(0, 80)}`;
}

export interface ReportServerErrorOptions {
  readonly requestId?: string;
  readonly operation?: string;
  readonly route?: string;
  /** When false, skip the optional Sentry adapter (structured log only). Default true. */
  readonly reportToSentry?: boolean;
}

let reporterPromise: Promise<ErrorReporter> | undefined;

async function resolveReporter(): Promise<ErrorReporter> {
  if (!monitoringConfig.sentryEnabled) return getNoopErrorReporter();
  reporterPromise ??= getErrorReporter({
    enabled: true,
    dsn: serverEnv.SENTRY_DSN,
    environment: serverEnv.SENTRY_ENVIRONMENT ?? serverEnv.DEPLOYMENT_ENV ?? serverEnv.NODE_ENV,
    serviceName: monitoringConfig.serviceName,
  });
  return reporterPromise;
}

/**
 * Structured server error log plus optional Sentry capture. Deduplicates by digest/message within a
 * short window so `logServerError` and `instrumentation.onRequestError` do not double-report.
 */
export function reportServerError(error: unknown, options: ReportServerErrorOptions = {}): void {
  const key = dedupeKey(error, options.requestId);
  if (!remember(key)) return;

  serverLogger.error("server.error", {
    event: "server.error",
    ...(options.requestId === undefined ? {} : { requestId: options.requestId }),
    ...(options.operation === undefined ? {} : { operation: options.operation }),
    ...(options.route === undefined ? {} : { route: options.route }),
    error: redact(error),
  });

  if (options.reportToSentry === false || !monitoringConfig.sentryEnabled) return;
  void resolveReporter().then((reporter) => {
    reporter.captureException(error, {
      ...(options.requestId === undefined ? {} : { requestId: options.requestId }),
      ...(options.operation === undefined ? {} : { operation: options.operation }),
      ...(options.route === undefined ? {} : { route: options.route }),
    });
  });
}
