# ADR-0016: Native Fetch HTTP Client, Error Model, and Retry Policy

## Status

Accepted (Verified in P6)

## Context

P6 turns the direction of [ADR-0005](./0005-native-fetch-networking.md) into code in `templates/base`. The client must work in Server Components, Client Components, Server Actions, and Route Handlers, support REST backends of any shape, and stay free of authentication, state management, and third-party networking libraries. Findings while implementing it:

1. **`AbortSignal.timeout` + `AbortSignal.any` (the ADR-0005 sketch) cannot express an operation-wide deadline across retries** and cannot tell a caller cancellation from a timeout without inspecting reasons that runtimes report inconsistently. A manual `AbortController` per operation with explicit state is deterministic.
2. **Backends disagree on error shapes.** Copying a server-authored `title`/`detail` into `error.message` leaks internals (SQL, stack fragments, hostnames).
3. **Cache options and credentials interact dangerously.** A request cached by the Next.js Data Cache while carrying `Authorization` or `Cookie` can be served to another user.
4. **Endpoints are often built from user input.** Anything that accepts absolute URLs turns the client into an SSRF primitive that also sends configured headers to the target.
5. **The base template must build and start with no API variables**, so configuration cannot be validated at import time.
6. **Zod is already a dependency** (environment contracts), so runtime response validation costs nothing extra.

## Decision

1. **Own a thin client over native `fetch`** in `src/lib/api/` (`createHttpClient`), with no new dependencies. The naming `serverFetch`/`clientFetch` from ADR-0005 became `serverApi`/`clientApi`, because the exports are clients with methods rather than fetch functions.
2. **Two instances, two entry points.** `serverApi` (`server.ts`, `import "server-only"`, private `API_BASE_URL`) and `clientApi` (`client.ts`, public `NEXT_PUBLIC_API_BASE_URL`, optionally a same-origin path). The core imports neither React, Next.js, nor the environment contracts; ESLint enforces it. Base URLs are resolved lazily, so both variables stay optional.
3. **Types.** Overloads infer the result from a Zod `schema`, from a non-JSON `parse` mode, or from an unchecked generic. The generic is documented as a compile-time promise only. No `any` and no assertions in the public typing.
4. **URLs are paths inside a configured base URL.** Absolute, protocol-relative, scheme-prefixed, backslash, fragment, and dot-segment endpoints are rejected. This is a path guard, explicitly not SSRF protection.
5. **One deadline per operation** (default 15 s), implemented with an `AbortController`, an abortable race, and an abortable sleep. Caller cancellation and timeout are distinguished by recorded state.
6. **Normalized `ApiError`.** Kinds `http`, `network`, `timeout`, `cancelled`, `parse`, `response-validation`, `invalid-request`. Messages are generic per status/kind; raw bodies, headers, and stacks are never exposed (`toJSON` is explicit; the cause stays internal). RFC 9457/7807 documents contribute only `type`, `code`, field errors, and request id. An `errorAdapter` opts into backend-specific formats. Guards use a `Symbol.for` brand so they work across module instances.
7. **Retry is opt-in and conservative.** `GET`/`HEAD`, 2 retries, 500 ms, factor 2, equal jitter, `Retry-After` honored but never waited beyond the remaining deadline or `maxDelayMs`. `401`/`403`, cancellation, timeout, parse, and validation failures are never retried. `POST`/`PATCH` require an `Idempotency-Key`.
8. **Extension points are per-client hooks** (`beforeRequest`, `afterResponse`, `beforeRetry`, `onError`), not global interceptors. A throwing hook aborts the operation with its own error.
9. **Authenticated-cache guard.** Caching options plus `Authorization`/`Cookie`/`Proxy-Authorization` are rejected unless `allowAuthenticatedCache` is set.
10. **Tests use the Node.js runner** (injected fetch, a local HTTP server, and the TypeScript compiler API). The template's source is run directly through Node's type stripping, so `src/lib/api/` uses relative `.ts` imports and the template's `tsconfig.json` enables `allowImportingTsExtensions` and `erasableSyntaxOnly`. Vitest, MSW, and Playwright remain P13.
11. **Pagination types** (`PageResponse`, `CursorResponse`, ...) are contracts in `src/types/pagination.ts`; there is no mandatory response envelope.

## Alternatives Considered

1. **`AbortSignal.timeout` + `AbortSignal.any`:** simpler, but per-attempt rather than per-operation and weaker at classifying the abort reason (see Context 1).
2. **`ky`, `ofetch`, axios:** an external dependency for behavior this ADR specifies precisely (see ADR-0005).
3. **A generic interceptor registry:** convenient, but global mutable state breaks isolation between clients and test runs and hides ordering. Per-client hooks keep the same power explicit.
4. **Surfacing server `detail`/`title` in messages:** friendlier for debugging, unsafe by default. Opt-in through `errorAdapter`.
5. **Bundling OpenAPI code generation now:** deferred; the typing contract (generic or schema) already accepts generated types.
6. **A Route Handler proxy (BFF) for the browser client:** a separate architectural decision with its own security surface, not part of P6.

## Consequences

- No networking dependency is added to generated applications and the client has no runtime dependency on Next Foundation packages.
- Both API variables are optional; using a client without configuration fails on first use with a clear `invalid-request` error.
- `src/lib/api/` is ~2 000 lines of owned code with 120 contract tests.
- Later phases attach at defined points: auth (`beforeRequest`), query (`ApiError.retryable`), forms (`fieldErrors`), caching (`next` options), observability (`beforeRetry`/`onError`, `requestId`).

## Trade-offs

- Owning the client means owning its bugs; the contract tests and the standalone validation are the mitigation.
- Hiding server messages makes debugging harder; the `requestId`, `code`, `status`, and `error.cause` (server-side logging) are the supported diagnostics.
- Redirect handling and DNS/IP-level SSRF controls are left to the platform and the deployment; the guide states this explicitly.
- Streaming request bodies and upload progress are not supported.
