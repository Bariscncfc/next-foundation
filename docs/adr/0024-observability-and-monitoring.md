# ADR-0024: Observability, Structured Logging, and Optional Exporters

## Status

Accepted (Verified in P14)

## Context

P14 adds observability on top of the P6 HTTP client, P11 safe errors/redaction, and P12 lab vitals. Requirements from the roadmap and implementation constraints:

1. **Telemetry must initialize cleanly without a collector.** Local and CI runs cannot require Jaeger, Datadog, or a Sentry project.
2. **Secrets must never appear in logs or client bundles.** P11 already redacts; logging must use that sink, not `console.error` with ad-hoc objects.
3. **`@vercel/otel` is the Next.js-recommended path** for `instrumentation.ts`, but its peer set is non-trivial. Sentry is explicitly optional and must not vendor-lock the template.
4. **Static rendering must stay the default.** Reading `headers()` from the locale layout for correlation would force every page dynamic (same class of problem as nonce CSP).
5. **Client JavaScript budgets are tight** after P12. Unconditional Web Vitals or Sentry SDK imports would regress `/[locale]` initial JS.
6. **`logServerError` and `onRequestError` can see the same failure.** Without dedupe, Sentry and logs double-count.

## Decision

1. **Structured JSON logger** (`src/lib/monitoring/logger.ts`) with server (`logger.server.ts`, always redacts) and client (`logger.client.ts`, allowlisted fields) entry points. Configurable via `LOG_LEVEL`.
2. **Correlation in the Proxy**, not the root layout: `ensureRequestIdHeader` + response `x-request-id`. Optional `runWithRequestContext` (AsyncLocalStorage) for Route Handlers and nested work.
3. **OpenTelemetry via `@vercel/otel`**, registered only when `OTEL_ENABLED=true` or `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Edge runtime skips registration. Sample rate uses standard `OTEL_TRACES_SAMPLER*` env vars.
4. **API metrics as P6 hooks** shared by `serverApi`, `clientApi`, and authenticated server clients. URLs redacted on the server; path-only on the client.
5. **Web Vitals behind `NEXT_PUBLIC_WEB_VITALS`**, loaded through `next/dynamic` so the default client bundle does not include the reporter. Optional `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` for intake; otherwise the client logger. No `/api` route in `templates/base` (playground overlay demonstrates intake).
6. **Sentry as a dynamic optional adapter** (`src/lib/monitoring/sentry.ts`). `@sentry/nextjs` is not a package dependency; ambient types allow the import to typecheck. `reportServerError` dedupes before log + optional capture.
7. **`logServerError` delegates to `reportServerError`**, which also backs `instrumentation.onRequestError`.

## Alternatives Considered

- **Always-on `@vercel/otel`.** Rejected: noisy without a collector and slower cold starts for every developer.
- **Ship `@sentry/nextjs` in the base template.** Rejected: vendor lock-in, large client/server footprint, contradicts “optional adapter”.
- **Correlation via `headers()` in the locale layout.** Rejected: makes every page dynamic under the App Router.
- **Third-party log SDK (Pino, Winston).** Rejected: unnecessary dependency; JSON lines on stdout are enough for collectors.
- **Datadog / New Relic agents.** Out of scope per the roadmap.

## Consequences

- Apps get useful logs and request ids with zero config.
- Enabling OTel or Sentry is an env (and for Sentry, install) change, not a rewrite.
- Default performance budgets remain achievable; Web Vitals are opt-in.
- Authors must still avoid putting secrets into log field values that are not key-matched by redaction (for example a bare token as `Error.message`).

## Trade-offs

- `@vercel/otel` peers add install weight even when OTel is disabled at runtime.
- API routes excluded from the Proxy matcher do not automatically receive `x-request-id` (handlers should call `ensureRequestIdHeader` when needed).
- Client API metrics use `console` through `clientLogger`; high-traffic browsers can be noisy unless `NEXT_PUBLIC_API_METRICS=false`.
