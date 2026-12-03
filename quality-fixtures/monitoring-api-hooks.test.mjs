// P6 HTTP client monitoring hooks: latency, failure, and timeout events without leaking secrets.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./monitoring-harness.mjs";

const { createHttpClient } = await importSource("lib/api/http-client.ts");
const { createApiMonitoringHooks } = await importSource("lib/monitoring/api-hooks.ts");
const { createLogger } = await importSource("lib/monitoring/logger.ts");
const { redact } = await importSource("lib/errors/redaction.ts");

describe("api monitoring hooks", () => {
  test("records successful request latency with a redacted URL", async () => {
    const lines = [];
    const logger = createLogger({
      serviceName: "test",
      level: "debug",
      write: (_level, line) => lines.push(JSON.parse(line)),
      prepareFields: (fields) => redact(fields),
    });
    const client = createHttpClient({
      baseUrl: "https://api.example.com",
      timeout: false,
      hooks: createApiMonitoringHooks({
        getLogger: () => logger,
        isEnabled: () => true,
        redactUrls: true,
      }),
      fetch: async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    await client.get("/items", { query: { access_token: "secret-token-value" } });
    const requestLog = lines.find((line) => line.event === "api.request");
    assert.ok(requestLog);
    assert.equal(requestLog.method, "GET");
    assert.equal(requestLog.status, 200);
    assert.equal(requestLog.ok, true);
    assert.ok(typeof requestLog.durationMs === "number");
    assert.match(requestLog.url, /access_token=%5BREDACTED%5D|access_token=\[REDACTED\]/);
    assert.ok(!JSON.stringify(requestLog).includes("secret-token-value"));
  });

  test("records timeout failures", async () => {
    const lines = [];
    const logger = createLogger({
      serviceName: "test",
      level: "debug",
      write: (_level, line) => lines.push(JSON.parse(line)),
    });
    const client = createHttpClient({
      baseUrl: "https://api.example.com",
      timeout: 10,
      hooks: createApiMonitoringHooks({
        getLogger: () => logger,
        isEnabled: () => true,
        redactUrls: false,
      }),
      fetch: async (_url, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    });
    await assert.rejects(() => client.get("/slow"));
    const failure = lines.find((line) => line.event === "api.failure");
    assert.ok(failure);
    assert.equal(failure.timeout, true);
    assert.equal(failure.kind, "timeout");
    assert.equal(failure.url, "https://api.example.com/slow");
  });

  test("disabled hooks emit nothing", async () => {
    const lines = [];
    const logger = createLogger({
      serviceName: "test",
      level: "debug",
      write: (_level, line) => lines.push(line),
    });
    const client = createHttpClient({
      baseUrl: "https://api.example.com",
      timeout: false,
      hooks: createApiMonitoringHooks({
        getLogger: () => logger,
        isEnabled: () => false,
      }),
      fetch: async () => new Response("{}", { status: 200 }),
    });
    await client.get("/noop");
    assert.equal(lines.length, 0);
  });
});
