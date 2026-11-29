# ADR-0005: Native Fetch-Based Networking

## Status

Accepted (Implementation details refined by [ADR-0016](./0016-native-fetch-http-client.md) in P6: the `serverFetch`/`clientFetch` names became `serverApi`/`clientApi`, and timeouts use a per-operation `AbortController` instead of `AbortSignal.timeout`/`AbortSignal.any`.)

## Context

Generated applications require a predictable, strongly typed HTTP layer supporting timeouts, request cancellation (`AbortSignal`), structured error normalization (`ApiError`), auth header/cookie propagation, and optional OpenAPI type integration across both Node.js/Edge server runtimes and modern browsers.

Historically, teams defaulted to `axios` or `ky`. However, Next.js extends and integrates directly with the Web standard `fetch()` API (`Request`, `Response`, `Headers`, `AbortSignal.timeout`, request memoization, and explicit Next.js `next: { revalidate, tags }` options).

## Decision

Implement the `api` module (`src/lib/api/`) as a **thin, zero-dependency typed wrapper around the native Web `fetch` API**:

- Provides explicit server and client request configurations (`serverFetch` / `clientFetch`) so server-only credentials or Next.js cache tags never leak into browser helpers.
- Enforces configurable timeouts via `AbortSignal.timeout` (composed with caller `AbortSignal` via `AbortSignal.any`).
- Parses JSON/text payloads safely as `unknown`, supports optional Zod response validation, and throws/returns a consistent `ApiError` model.
- Restricts any automatic retry logic strictly to safe idempotent methods (`GET`, `HEAD`).

## Alternatives Considered

1. **Axios:** Adds unnecessary client bundle weight, relies on `XMLHttpRequest` / custom adapters rather than Web `fetch`, and bypasses native Next.js `fetch` request memoization and cache-tag options on the server.
2. **Third-Party Fetch Wrappers (`ky`, `ofetch`):** Lighter than Axios, but introduce an external dependency for ~120 lines of straightforward TypeScript that senior engineers benefit from owning directly in `src/lib/api/`.
3. **tRPC / GraphQL Client by Default:** Assumes control over a TypeScript monorepo backend or GraphQL gateway, violating our backend-independent architecture. Teams using REST/OpenAPI or heterogeneous backends need standard HTTP first.

## Consequences

- Zero third-party networking bundle overhead.
- Native compatibility with Next.js server caching options, MSW (`msw` intercepts native `fetch` cleanly), OpenTelemetry `fetch` auto-instrumentation, and `openapi-typescript` helpers.

## Trade-offs

- Features that Axios provides out of the box (upload progress events on large binary transfers) must use `XMLHttpRequest` or streaming primitives selectively if a specific application requires upload progress bars.
