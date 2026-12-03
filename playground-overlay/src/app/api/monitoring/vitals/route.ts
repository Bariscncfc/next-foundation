import { monitoringConfig } from "@/config/monitoring";
import { requestIdFromHeaders } from "@/lib/monitoring/correlation";
import { serverLogger } from "@/lib/monitoring/logger.server";
import { webVitalMetricSchema } from "@/lib/monitoring/web-vitals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_048;

/**
 * Playground-only Core Web Vitals intake. The base template has no `/api` routes; generated apps
 * that want same-origin intake can copy this handler. Accepts only the allowlisted metric shape.
 */
export async function POST(request: Request): Promise<Response> {
  if (!monitoringConfig.webVitals) {
    return new Response(null, { status: 404 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }

  const parsed = webVitalMetricSchema.safeParse(raw);
  if (!parsed.success) {
    return new Response(null, { status: 400 });
  }

  const requestId = requestIdFromHeaders(request.headers);
  serverLogger.info("web.vital", {
    event: "web.vital",
    ...(requestId === undefined ? {} : { requestId }),
    name: parsed.data.name,
    value: parsed.data.value,
    ...(parsed.data.rating === undefined ? {} : { rating: parsed.data.rating }),
    ...(parsed.data.route === undefined ? {} : { route: parsed.data.route }),
    ...(parsed.data.navigationType === undefined
      ? {}
      : { navigationType: parsed.data.navigationType }),
  });

  return new Response(null, { status: 204 });
}
