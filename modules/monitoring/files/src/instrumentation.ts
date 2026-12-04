// Next.js instrumentation entry. Runs once per server instance before requests are handled.
// OpenTelemetry and the optional Sentry adapter activate only when configured; without credentials
// this file still loads cleanly and leaves monitoring at structured logs only.
import { parseRequestId, REQUEST_ID_HEADER } from "@/lib/monitoring/correlation";
import { serverLogger } from "@/lib/monitoring/logger.server";
import { registerOpenTelemetry } from "@/lib/monitoring/otel.server";
import { reportServerError } from "@/lib/monitoring/report-error";
import { registerGracefulShutdown } from "@/lib/runtime/graceful-shutdown";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "edge") {
    // Edge: keep the surface minimal. Full Node OTel registration runs in the Node server runtime.
    return;
  }
  registerGracefulShutdown((message, attributes) => {
    serverLogger.info(message, attributes);
  });
  await registerOpenTelemetry();
}

function headersFrom(input: Headers | Record<string, string | string[] | undefined>): Headers {
  if (input instanceof Headers) return input;
  const headers = new Headers();
  for (const [name, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) headers.append(name, entry);
    } else {
      headers.set(name, value);
    }
  }
  return headers;
}

/**
 * Called by Next.js for uncaught request errors. Structured logging + optional Sentry, deduped with
 * `logServerError` so the same failure is not reported twice.
 */
export function onRequestError(
  error: unknown,
  request: {
    readonly path: string;
    readonly method: string;
    readonly headers: Headers | Record<string, string | string[] | undefined>;
  },
  context: { readonly routerKind: string; readonly routePath: string; readonly routeType: string },
): void {
  const headers = headersFrom(request.headers);
  const requestId = parseRequestId(
    headers.get(REQUEST_ID_HEADER) ?? headers.get("x-correlation-id"),
  );
  reportServerError(error, {
    requestId,
    operation: `${request.method} ${context.routePath}`,
    route: context.routePath,
  });
}
