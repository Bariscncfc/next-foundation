// Deduped server error reporting: structured log once, optional Sentry skipped without a DSN.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import { importSource } from "./monitoring-harness.mjs";

const server = await importSource("lib/errors/server.ts");
const { reportServerError, resetErrorReportDedupeForTests } = await importSource(
  "lib/monitoring/report-error.ts",
);

const SECRET = "synthetic-credential-0001";

let logged;
let originalConsoleError;
beforeEach(() => {
  resetErrorReportDedupeForTests();
  logged = [];
  originalConsoleError = console.error;
  console.error = (...args) => logged.push(args);
});
afterEach(() => {
  console.error = originalConsoleError;
});

describe("reportServerError", () => {
  test("writes one redacted structured log line", () => {
    reportServerError(new Error(`boom password=${SECRET}`), {
      requestId: "req-42",
      operation: "demo.op",
    });
    assert.equal(logged.length, 1);
    const line = String(logged[0][0]);
    const entry = JSON.parse(line);
    assert.equal(entry.event, "server.error");
    assert.equal(entry.requestId, "req-42");
    assert.equal(entry.operation, "demo.op");
    assert.ok(!line.includes(SECRET));
  });

  test("dedupes the same digest within the window", () => {
    const error = Object.assign(new Error("hidden"), { digest: "2954613417" });
    reportServerError(error, { requestId: "a" });
    reportServerError(error, { requestId: "b" });
    assert.equal(logged.length, 1);
  });

  test("logServerError uses the structured reporter", () => {
    server.logServerError(new Error(`Authorization: Bearer ${SECRET}`), {
      operation: "projects.create",
      requestId: "r-1",
    });
    assert.equal(logged.length, 1);
    const line = String(logged[0][0]);
    assert.ok(line.includes("projects.create"));
    assert.ok(!line.includes(SECRET));
    assert.ok(line.includes("[REDACTED]"));
  });
});
