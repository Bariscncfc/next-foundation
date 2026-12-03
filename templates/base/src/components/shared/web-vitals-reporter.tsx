"use client";

import { useReportWebVitals } from "@/hooks/use-report-web-vitals";
import { clientLogger } from "@/lib/monitoring/logger.client";
import { sendWebVital, toWebVitalPayload } from "@/lib/monitoring/web-vitals";

function currentRoute(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const path = window.location.pathname;
  return /^\/[A-Za-z0-9\-._/~]*$/.test(path) ? path : undefined;
}

function resolveEndpoint(): string | undefined {
  const configured = process.env.NEXT_PUBLIC_WEB_VITALS_ENDPOINT;
  if (configured === undefined || configured.trim() === "") return undefined;
  if (configured.startsWith("/")) return configured;
  try {
    const url = new URL(configured);
    return url.protocol === "https:" || url.hostname === "localhost" ? configured : undefined;
  } catch {
    return undefined;
  }
}

function reportWebVital(metric: {
  name: string;
  value: number;
  rating?: string;
  delta?: number;
  id?: string;
  navigationType?: string;
}): void {
  const payload = toWebVitalPayload(metric, currentRoute());
  if (payload === undefined) return;
  const endpoint = resolveEndpoint();
  if (endpoint !== undefined) {
    sendWebVital(payload, endpoint);
    return;
  }
  clientLogger.info("web.vital", {
    event: "web.vital",
    name: payload.name,
    value: payload.value,
    ...(payload.rating === undefined ? {} : { rating: payload.rating }),
    ...(payload.route === undefined ? {} : { route: payload.route }),
  });
}

/**
 * Mount once in the locale layout when `NEXT_PUBLIC_WEB_VITALS=true`. Renders nothing and keeps the
 * client boundary to this module. The callback is module-scoped so the hook does not re-subscribe.
 */
export function WebVitalsReporter() {
  useReportWebVitals(reportWebVital);
  return null;
}
