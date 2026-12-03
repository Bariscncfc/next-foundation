// Core Web Vitals payload shaping and allowlist validation (P14).
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./monitoring-harness.mjs";

const { toWebVitalPayload, webVitalMetricSchema } = await importSource(
  "lib/monitoring/web-vitals.ts",
);

describe("web vitals payloads", () => {
  test("accepts Core Web Vitals metrics and a safe route", () => {
    const payload = toWebVitalPayload(
      { name: "LCP", value: 1200, rating: "good", id: "v1", navigationType: "navigate" },
      "/en/showcase",
    );
    assert.deepEqual(payload, {
      name: "LCP",
      value: 1200,
      rating: "good",
      id: "v1",
      navigationType: "navigate",
      route: "/en/showcase",
    });
  });

  test("rejects unknown metrics, non-finite values, and unsafe routes", () => {
    assert.equal(toWebVitalPayload({ name: "FPS", value: 60 }), undefined);
    assert.equal(toWebVitalPayload({ name: "CLS", value: Number.NaN }), undefined);
    assert.equal(toWebVitalPayload({ name: "INP", value: 10 }, "/en?token=secret"), undefined);
    assert.equal(
      webVitalMetricSchema.safeParse({ name: "LCP", value: 1, route: "https://x" }).success,
      false,
    );
  });
});
