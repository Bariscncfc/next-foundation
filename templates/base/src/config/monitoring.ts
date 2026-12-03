// Monitoring and observability settings. Read by `instrumentation.ts`, the structured logger, the
// HTTP client hooks, and the Web Vitals reporter. Nothing here is secret: DSNs and other credentials
// stay in `env.server.ts` and are loaded only by server-only reporters. This module must stay free of
// `server-only` so `instrumentation.ts` and Client Components can import the public flags.
import { z } from "zod";

import { parseEnv } from "./parse-env";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface MonitoringConfig {
  /** Minimum level written by the structured logger. */
  readonly logLevel: LogLevel;
  /** Service name attached to logs and OpenTelemetry resource attributes. */
  readonly serviceName: string;
  /**
   * When true, `instrumentation.ts` registers `@vercel/otel`. Defaults to true only when an OTLP
   * endpoint is configured, so local and CI runs stay quiet without a collector.
   */
  readonly otelEnabled: boolean;
  /** Sample rate for traces in `[0, 1]`. Ignored when OpenTelemetry is disabled. */
  readonly otelSampleRate: number;
  /** Records API latency, failures, and timeouts through the P6 HTTP client hooks. */
  readonly apiMetrics: boolean;
  /**
   * When true, the client Web Vitals reporter mounts and posts metrics to the same-origin
   * `/api/monitoring/vitals` route. Public because it must be known at build time.
   */
  readonly webVitals: boolean;
  /**
   * When true, the optional Sentry adapter is considered. The DSN itself lives in server env and is
   * never read here.
   */
  readonly sentryEnabled: boolean;
}

const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;

function defaultLogLevel(nodeEnv: string | undefined): LogLevel {
  return nodeEnv === "production" ? "info" : "debug";
}

function parseSampleRate(value: string | undefined): number {
  if (value === undefined || value === "") return 1;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return 1;
  return parsed;
}

const monitoringEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  OTEL_SERVICE_NAME: z.string().min(1).max(128).optional(),
  OTEL_ENABLED: z.enum(["true", "false"]).optional(),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  OTEL_TRACES_SAMPLER_ARG: z.string().optional(),
  MONITORING_API_METRICS: z.enum(["true", "false"]).optional(),
  NEXT_PUBLIC_WEB_VITALS: z.enum(["true", "false"]).optional(),
  // Presence only here; format is validated in env.server.ts when the DSN is used.
  SENTRY_DSN: z.string().optional(),
});

/** Resolves monitoring configuration from environment input. Pure, for tests. */
export function resolveMonitoringConfig(
  input: Readonly<Record<string, string | undefined>>,
): MonitoringConfig {
  const env = parseEnv(monitoringEnvSchema, input, "server");
  const hasOtlpEndpoint =
    typeof env.OTEL_EXPORTER_OTLP_ENDPOINT === "string" &&
    env.OTEL_EXPORTER_OTLP_ENDPOINT.trim() !== "";
  const otelEnabled =
    env.OTEL_ENABLED === "true" || (env.OTEL_ENABLED !== "false" && hasOtlpEndpoint);
  const sentryEnabled =
    typeof env.SENTRY_DSN === "string" &&
    env.SENTRY_DSN.trim() !== "" &&
    env.SENTRY_DSN.trim().toLowerCase() !== "undefined";

  return {
    logLevel: env.LOG_LEVEL ?? defaultLogLevel(env.NODE_ENV),
    serviceName: env.OTEL_SERVICE_NAME ?? "next-foundation-app",
    otelEnabled,
    otelSampleRate: parseSampleRate(env.OTEL_TRACES_SAMPLER_ARG),
    apiMetrics: env.MONITORING_API_METRICS !== "false",
    webVitals: env.NEXT_PUBLIC_WEB_VITALS === "true",
    sentryEnabled,
  };
}

export const monitoringConfig: MonitoringConfig = resolveMonitoringConfig({
  NODE_ENV: process.env.NODE_ENV,
  LOG_LEVEL: process.env.LOG_LEVEL,
  OTEL_SERVICE_NAME: process.env.OTEL_SERVICE_NAME,
  OTEL_ENABLED: process.env.OTEL_ENABLED,
  OTEL_EXPORTER_OTLP_ENDPOINT: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_TRACES_SAMPLER_ARG: process.env.OTEL_TRACES_SAMPLER_ARG,
  MONITORING_API_METRICS: process.env.MONITORING_API_METRICS,
  NEXT_PUBLIC_WEB_VITALS: process.env.NEXT_PUBLIC_WEB_VITALS,
  // Presence only; the value is never logged from this module.
  SENTRY_DSN: process.env.SENTRY_DSN,
});
