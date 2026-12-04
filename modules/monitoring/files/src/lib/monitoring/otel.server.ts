import "server-only";

import { monitoringConfig } from "@/config/monitoring";

import { serverLogger } from "./logger.server.ts";

let registered = false;

/**
 * Registers OpenTelemetry through `@vercel/otel` when enabled. No-ops without credentials or when
 * `OTEL_ENABLED` is false, so local and CI runs need no collector. Failures are logged once and
 * never crash the server.
 */
export async function registerOpenTelemetry(): Promise<void> {
  if (registered || !monitoringConfig.otelEnabled) return;
  registered = true;
  try {
    const { registerOTel } = await import("@vercel/otel");
    if (
      monitoringConfig.otelSampleRate > 0 &&
      monitoringConfig.otelSampleRate < 1 &&
      process.env.OTEL_TRACES_SAMPLER_ARG === undefined
    ) {
      process.env.OTEL_TRACES_SAMPLER_ARG = String(monitoringConfig.otelSampleRate);
    }
    registerOTel({
      serviceName: monitoringConfig.serviceName,
      traceSampler:
        monitoringConfig.otelSampleRate >= 1
          ? "always_on"
          : monitoringConfig.otelSampleRate <= 0
            ? "always_off"
            : "parentbased_traceidratio",
    });
    serverLogger.info("otel.registered", { event: "otel.registered" });
  } catch (error) {
    serverLogger.warn("otel.registration_failed", {
      event: "otel.registration_failed",
      reason: error instanceof Error ? error.name : "unknown",
    });
  }
}
