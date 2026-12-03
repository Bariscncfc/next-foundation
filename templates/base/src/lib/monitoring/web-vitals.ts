// Core Web Vitals reporting helpers. The hook itself comes from `next/web-vitals`; this module
// shapes a safe, allowlisted payload and delivers it without blocking the page.
import { z } from "zod";

const metricNameSchema = z.enum(["CLS", "FCP", "INP", "LCP", "TTFB"]);
const ratingSchema = z.enum(["good", "needs-improvement", "poor"]);

export const webVitalMetricSchema = z.object({
  name: metricNameSchema,
  value: z.number().finite(),
  rating: ratingSchema.optional(),
  delta: z.number().finite().optional(),
  id: z.string().min(1).max(128).optional(),
  navigationType: z.string().min(1).max(64).optional(),
  // Path only — never a full URL with query (may contain tokens).
  route: z
    .string()
    .max(200)
    .regex(/^\/[A-Za-z0-9\-._/~]*$/)
    .optional(),
});

export type WebVitalMetric = z.infer<typeof webVitalMetricSchema>;

export type ReportWebVitalsMetric = {
  readonly name: string;
  readonly value: number;
  readonly rating?: string;
  readonly delta?: number;
  readonly id?: string;
  readonly navigationType?: string;
};

/** Builds a same-origin vitals payload from a `useReportWebVitals` metric. Drops unsafe fields. */
export function toWebVitalPayload(
  metric: ReportWebVitalsMetric,
  route?: string,
): WebVitalMetric | undefined {
  const parsed = webVitalMetricSchema.safeParse({
    name: metric.name,
    value: metric.value,
    rating: metric.rating,
    delta: metric.delta,
    id: metric.id,
    navigationType: metric.navigationType,
    route,
  });
  if (!parsed.success) return undefined;
  // Drop keys Zod keeps as `undefined` so JSON bodies stay compact.
  return Object.fromEntries(
    Object.entries(parsed.data).filter(([, value]) => value !== undefined),
  ) as WebVitalMetric;
}

/**
 * Delivers a vitals payload. When `endpoint` is set (absolute https or a root-relative path), uses
 * `sendBeacon` / `fetch`. Otherwise callers should log locally — the base template has no API route.
 */
export function sendWebVital(payload: WebVitalMetric, endpoint: string | undefined): void {
  if (endpoint === undefined || endpoint.trim() === "") return;
  const body = JSON.stringify(payload);
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon(endpoint, blob)) return;
  }
  void fetch(endpoint, {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => {
    // Reporting must never surface to the user.
  });
}
