// Structured logging and redaction (P14): levels, JSON shape, secret masking, client allowlist.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./monitoring-harness.mjs";

const { createLogger } = await importSource("lib/monitoring/logger.ts");
const { shouldLog } = await importSource("lib/monitoring/levels.ts");
const { redact } = await importSource("lib/errors/redaction.ts");
const { resolveMonitoringConfig } = await importSource("config/monitoring.ts");

const SECRET = "synthetic-credential-0001";

describe("log levels", () => {
  test("shouldLog respects the configured minimum", () => {
    assert.equal(shouldLog("debug", "info"), false);
    assert.equal(shouldLog("info", "info"), true);
    assert.equal(shouldLog("error", "warn"), true);
  });
});

describe("createLogger", () => {
  test("emits one JSON line with service, level, and redacted fields", () => {
    const lines = [];
    const logger = createLogger({
      serviceName: "test-app",
      level: "info",
      now: () => "2026-01-01T00:00:00.000Z",
      write: (_level, line) => lines.push(line),
      prepareFields: (fields) => redact(fields),
    });
    logger.info("hello", {
      authorization: `Bearer ${SECRET}`,
      requestId: "req-1",
      cookie: "session=abc",
    });
    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0]);
    assert.equal(entry.ts, "2026-01-01T00:00:00.000Z");
    assert.equal(entry.level, "info");
    assert.equal(entry.service, "test-app");
    assert.equal(entry.msg, "hello");
    assert.equal(entry.requestId, "req-1");
    assert.equal(entry.authorization, "[REDACTED]");
    assert.equal(entry.cookie, "[REDACTED]");
    assert.ok(!lines[0].includes(SECRET));
  });

  test("child loggers merge base fields and honor level filtering", () => {
    const lines = [];
    const logger = createLogger({
      serviceName: "test-app",
      level: "warn",
      write: (_level, line) => lines.push(line),
    });
    logger.child({ feature: "billing" }).info("skipped");
    logger.child({ feature: "billing" }).error("kept");
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).feature, "billing");
    assert.equal(JSON.parse(lines[0]).level, "error");
  });
});

describe("monitoring config", () => {
  test("defaults keep OTel and Sentry off without credentials", () => {
    const config = resolveMonitoringConfig({ NODE_ENV: "production" });
    assert.equal(config.otelEnabled, false);
    assert.equal(config.sentryEnabled, false);
    assert.equal(config.webVitals, false);
    assert.equal(config.logLevel, "info");
    assert.equal(config.apiMetrics, true);
  });

  test("OTel enables from an OTLP endpoint or an explicit flag", () => {
    assert.equal(
      resolveMonitoringConfig({
        NODE_ENV: "production",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
      }).otelEnabled,
      true,
    );
    assert.equal(
      resolveMonitoringConfig({ NODE_ENV: "production", OTEL_ENABLED: "true" }).otelEnabled,
      true,
    );
    assert.equal(
      resolveMonitoringConfig({
        NODE_ENV: "production",
        OTEL_ENABLED: "false",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
      }).otelEnabled,
      false,
    );
  });

  test("Sentry enables only when a DSN is present", () => {
    assert.equal(
      resolveMonitoringConfig({
        NODE_ENV: "production",
        SENTRY_DSN: "https://example.com/sentry",
      }).sentryEnabled,
      true,
    );
  });
});
