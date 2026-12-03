# Observability & Monitoring

Vendor-neutral logging, correlation, OpenTelemetry, Core Web Vitals, and an optional Sentry adapter for apps generated from `templates/base` (P14). Monitoring works without external credentials: structured logs always; exporters stay off until configured.

---

## 1. Principles

1. **No credentials required.** The app boots, builds, and serves with every monitoring variable unset.
2. **Redact before emit.** Server logs run through `redact` (`src/lib/errors/redaction.ts`). Never log tokens, cookies, raw bodies, or personal data.
3. **Correlate requests.** The Proxy ensures a validated `x-request-id` on every matched request and echoes it on the response.
4. **Avoid duplicates.** `logServerError` and `instrumentation.onRequestError` share `reportServerError`, which dedupes by digest/message.
5. **Minimize client cost.** Web Vitals load only when `NEXT_PUBLIC_WEB_VITALS=true`, in an async chunk. Sentry is never a required dependency.
6. **Preserve static rendering.** Correlation and logging do not call `headers()` from shared layouts.

---

## 2. Structured logging

| Entry | Runtime | Notes |
| :--- | :--- | :--- |
| `serverLogger` | Server | JSON lines, redacted, pulls `requestId` / `operation` / `route` from `runWithRequestContext` |
| `clientLogger` | Browser | Allowlisted primitives only; drops secret-shaped keys |

Levels: `debug` \| `info` \| `warn` \| `error`. Set `LOG_LEVEL` (default `debug` outside production, `info` in production).

```ts
import { serverLogger } from "@/lib/monitoring/logger.server";
import { runWithRequestContext } from "@/lib/monitoring/context.server";

runWithRequestContext({ requestId, operation: "projects.list" }, () => {
  serverLogger.info("projects.listed", { count: items.length });
});
```

---

## 3. Correlation ids

- Header: `x-request-id` (`REQUEST_ID_HEADER` in `src/lib/monitoring/correlation.ts`).
- Proxy (`src/i18n/proxy.ts`) calls `ensureRequestIdHeader` and sets the response header.
- Route Handlers: `requestIdFrom(request)` / `errorResponse(error, { requestId })` (P11).
- P6 clients already propagate and read the same header.

---

## 4. OpenTelemetry

`src/instrumentation.ts` calls `registerOpenTelemetry()` in the Node runtime only.

| Variable | Effect |
| :--- | :--- |
| `OTEL_ENABLED=true` | Force registration |
| `OTEL_ENABLED=false` | Force off |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | When set (and not forced off), enables OTel |
| `OTEL_SERVICE_NAME` | Resource service name (default `next-foundation-app`) |
| `OTEL_TRACES_SAMPLER_ARG` | Sample rate in `[0, 1]` |

Uses `@vercel/otel`. Without an endpoint or flag, registration is skipped.

---

## 5. API metrics

`serverApi`, `clientApi`, and authenticated server clients attach `createApiMonitoringHooks`:

- `api.request` — method, redacted/path-only URL, status, `durationMs`
- `api.failure` — kind, status, timeout flag
- `api.retry` — attempt metadata

Disable with `MONITORING_API_METRICS=false` (server) or `NEXT_PUBLIC_API_METRICS=false` (browser).

---

## 6. Core Web Vitals

1. Set `NEXT_PUBLIC_WEB_VITALS=true` and rebuild.
2. `WebVitalsGate` in the locale layout dynamically loads `WebVitalsReporter`.
3. Metrics go to `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` when set (allowlisted payload via `sendBeacon` / `fetch`); otherwise `clientLogger` records them. The base template has **no** `/api` route — copy the playground handler (`playground-overlay/.../api/monitoring/vitals`) into an app if you want same-origin intake.

Lab vitals remain the P12 `pnpm measure:vitals` script; this path is field RUM.

---

## 7. Optional Sentry

1. Install `@sentry/nextjs` in the generated app (not shipped by default).
2. Set `SENTRY_DSN` (https). Optional `SENTRY_ENVIRONMENT`.
3. `getErrorReporter` loads the package dynamically; missing package or DSN → no-op.

Do not put the DSN in `NEXT_PUBLIC_*`. Client Sentry is out of scope for the base template.

---

## 8. Configuration reference

See `templates/base/.env.example` and `src/config/monitoring.ts`. Server secrets (`SENTRY_DSN`) are also declared in `src/config/env.server.ts`.

---

## 9. Testing

```bash
pnpm test:monitoring
```

Covers log redaction, correlation validation, API hooks, Web Vitals payloads, deduped error reporting, and structural wiring. Also run by CI and `pnpm validate:standalone`.
