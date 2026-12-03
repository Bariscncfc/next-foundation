# API & Networking Guide

How generated applications talk to backends. The layer lives in `src/lib/api/`, has **no third-party dependencies** (native `fetch`, `Headers`, `AbortController`, and the already-present Zod), and is plain TypeScript: a generated app has no runtime dependency on Next Foundation packages. Decision record: [ADR-0016](../adr/0016-native-fetch-http-client.md).

---

## 1. Files and Entry Points

| File | Purpose |
| :--- | :--- |
| `src/lib/api/http-client.ts` | `createHttpClient(options)`: the client factory (request pipeline, retry loop, hooks) |
| `src/lib/api/server.ts` | `serverApi`: client for Server Components, Server Actions, and Route Handlers (`import "server-only"`) |
| `src/lib/api/client.ts` | `clientApi`: client for Client Components (browser) |
| `src/lib/api/errors.ts` | `ApiError`, type guards, Problem Details parsing, error adapter contract |
| `src/lib/api/types.ts` | Public types (type-only) |
| `src/lib/api/url.ts`, `timeout.ts`, `retry.ts`, `response.ts` | Internal building blocks (URL guard, deadline/cancellation, retry policy, body parsing) |
| `src/types/pagination.ts` | `PageParams`, `CursorParams`, `SortParams`, `PageResponse<T>`, `CursorResponse<T>` |

There are no barrel files. Import the module you need (`@/lib/api/errors`, `@/lib/api/server`, ...). Files in `src/lib/api/` import each other with relative `.ts` specifiers so the contract tests can run them directly with Node.

### Server and client separation

| | `serverApi` | `clientApi` |
| :--- | :--- | :--- |
| Import from | `@/lib/api/server` | `@/lib/api/client` |
| Use in | Server Components, Server Actions, Route Handlers, `*.server.ts` data functions | Client Components (effects, event handlers, later query functions) |
| Configuration | `API_BASE_URL` (private, read at runtime) | `NEXT_PUBLIC_API_BASE_URL` (public, inlined at build time) |
| Credentials | May forward server-only credentials (added in P8 through hooks) | Never holds credentials; browser `fetch` defaults apply |
| Next.js cache options | Supported (`cache`, `next.revalidate`, `next.tags`) | Ignored by browsers |

Guards: `server.ts` imports `server-only`, so a Client Component that imports it fails the build. ESLint adds `local/no-server-imports-in-client` and a `no-restricted-imports` block that keeps the core of `src/lib/api/` free of React, Next.js, query/state libraries, and the server entry point. Both are covered by lint fixtures, and `pnpm validate:standalone` proves the private URL never reaches `.next/static`.

---

## 2. Configuration

Both variables are **optional**: builds and production starts succeed without them and a missing value fails on the first request with an `invalid-request` `ApiError` that names the variable.

```bash
# .env.local
API_BASE_URL=https://api.example.com/v1                # server only
NEXT_PUBLIC_API_BASE_URL=https://api.example.com/v1    # browser, public
# or a same-origin path (for example in front of your own Route Handlers):
NEXT_PUBLIC_API_BASE_URL=/api
```

- `API_BASE_URL` must be an absolute `http(s)` URL. `NEXT_PUBLIC_API_BASE_URL` may also be a root-relative path (resolved against `window.location.origin` in the browser; using it during server rendering is an error).
- Base URLs cannot contain credentials, a query string, or a fragment. Never put secrets in `NEXT_PUBLIC_*` variables.
- Custom backends: call `createHttpClient({ baseUrl, ... })` once per backend and export the instance from the module that owns it (for example `src/lib/billing-api.ts`). Clients are independent, immutable after creation, and share no global state.

---

## 3. Making Requests

```ts
import { serverApi } from "@/lib/api/server";
import { z } from "zod";

const userSchema = z.object({ id: z.string(), name: z.string() });

// Schema: validated at runtime, the type is inferred from the schema.
const user = await serverApi.get("/users/42", { schema: userSchema });

// Generic: a compile-time promise only (see below).
const draft = await serverApi.get<{ id: string }>("/drafts/1");

// Mutations
await serverApi.post("/users", { json: { name: "Ada" }, schema: userSchema });
await serverApi.patch("/users/42", { json: { name: "Grace" } });
await serverApi.delete("/users/42", { parse: "none" });
```

Methods: `request` (generic, `method` option, default `GET`), `get`, `head`, `post`, `put`, `patch`, `delete`, and `requestWithMeta` (same as `request` but resolves with `{ data, status, statusText, headers, url, requestId, attempts }`).

> **Generics are not validation.** `api.get<User>(...)` only tells TypeScript what to expect; nothing checks the response. Use `schema` for any data you do not control. With a `schema` the result type is `z.output<typeof schema>`, and a mismatch throws a `response-validation` error.

### Options

| Option | Behavior |
| :--- | :--- |
| `query` | Appended to the endpoint's own query string. Arrays become repeated keys (`?tag=a&tag=b`); `null`/`undefined` are omitted; a key present in both the endpoint and `query` is rejected |
| `headers` | Merged with client defaults through `Headers` (case-insensitive). Precedence, lowest to highest: automatic headers (`Accept`, `Content-Type`), client defaults, request headers, then per-attempt `beforeRequest` hooks |
| `json` | Serialized with `JSON.stringify`; sets `Content-Type: application/json`. Exclusive with `body` |
| `body` | Sent unchanged (`FormData`, `URLSearchParams`, `Blob`, `string`, `ArrayBuffer`). For `FormData` the client never sets `Content-Type` so the browser/runtime adds the multipart boundary. Streams are not accepted (not replayable, inconsistent in browsers) |
| `parse` | `"json"` (default), `"text"`, `"blob"`, `"arrayBuffer"`, `"raw"` (the `Response`), `"none"` |
| `schema` | Zod schema for the parsed JSON |
| `timeout` | Whole-operation deadline in ms (default `15000`), `false` to disable |
| `signal` | Caller cancellation |
| `retry` | See §6 |
| `cache`, `next`, `credentials`, `redirect`, `mode`, ... | Forwarded to `fetch` unchanged |
| `allowAuthenticatedCache` | See §8 |

`GET` and `HEAD` cannot have a body (the types and the runtime both reject it). The default client options (`timeout`, `retry`, `headers`, `hooks`, `errorAdapter`, `requestIdHeader`, pass-through fetch options) are copied when the client is created, so mutating the objects you passed later has no effect.

---

## 4. URLs and Their Limits

Endpoints are **relative paths inside the base URL's path prefix**: with `baseUrl: "https://api.example.com/v1"`, `get("/users")` requests `https://api.example.com/v1/users`.

Rejected with an `invalid-request` error: absolute URLs (`https://evil.example`), protocol-relative URLs (`//evil.example`), other schemes (`javascript:`, `file:`), backslashes, control characters and spaces, fragments, and dot segments (`/../admin`, including percent-encoded forms).

> **This is a path guard, not SSRF protection.** It stops an endpoint (even one built from user input) from sending a request, and any configured headers, to another host or from climbing out of the API prefix. It cannot stop a backend from redirecting elsewhere (follow the native `redirect` option semantics; use `redirect: "manual"` or `"error"` where that matters) and it does not inspect DNS or IP addresses. Never forward arbitrary user-provided URLs to a server-side client, and never build an open proxy on top of it. If you must call user-supplied hosts, validate them against an allowlist at the network layer.

---

## 5. Responses

The body is read **once**. Successful responses are consumed according to `parse`:

| Situation | Result |
| :--- | :--- |
| `204`, `205`, `HEAD`, or an empty body with `json` | `undefined` (validated against `schema` if one is given, so a non-optional schema fails with `response-validation`) |
| Invalid JSON | `parse` error (the raw body is not exposed) |
| `text`, `blob`, `arrayBuffer` | Returned as read |
| `raw` | The untouched `Response`. The caller owns the body, and the deadline stops applying once the headers arrived; cancellation still works |
| `none` | The body is discarded |

There is **no universal response envelope**: `{ data, meta }` shapes are backend-specific and belong in a schema or a service function. The pagination types in `src/types/pagination.ts` are contracts you can adopt or ignore; they carry no runtime code:

```ts
import type { PageResponse } from "@/types/pagination";
const page = await serverApi.get("/users", { query: { page: 1, pageSize: 20 }, schema: pageSchema });
```

---

## 6. Retry, Timeout, and Cancellation

### Timeout and cancellation

One deadline covers the **whole operation**, including retries and the body read: `timeout` (default 15 s) bounds the total time, not each attempt. A caller `signal` composes with it. The failure kind tells you which one fired: `timeout` or `cancelled`. An already-aborted signal rejects before anything is sent, and no timers or listeners are left behind after the operation settles.

### Retry

**Disabled by default.** Enable it per client or per request:

```ts
await serverApi.get("/users", { retry: true });                         // defaults
await serverApi.get("/users", { retry: { maxRetries: 1, jitter: false } });
```

Defaults when enabled: at most `2` retries, `500 ms` initial delay, factor `2`, `5000 ms` maximum delay, equal jitter, methods `GET` and `HEAD`, statuses `408`, `429`, `502`, `503`, `504`, plus network errors. Rules that cannot be configured away:

- Cancellation, timeouts, validation errors, parse errors, `401`, and `403` are **never** retried.
- Only `GET` and `HEAD` are retried by default. `PUT` and `DELETE` can be added through `methods`; `POST` and `PATCH` can be listed too, but are then retried only when the request carries an `Idempotency-Key` header.
- `Retry-After` (seconds or an HTTP date) is honored. If it exceeds `maxDelayMs`, or does not fit into the remaining deadline, the operation fails immediately with the last error instead of waiting.

---

## 7. Errors

Every failure rejects with an `ApiError` (see `src/lib/api/errors.ts`):

| `kind` | Meaning | `retryable` |
| :--- | :--- | :--- |
| `http` | Non-2xx response (`status`, `code`, `fieldErrors`, `requestId`, `problemType`) | for the retryable statuses |
| `network` | `fetch` rejected (offline, DNS, TLS, connection reset) | yes |
| `timeout` | The deadline passed | yes |
| `cancelled` | The caller's signal aborted | no |
| `parse` | Success status, unreadable or invalid JSON | no |
| `response-validation` | The body did not match `schema` (`fieldErrors` hold the paths) | no |
| `invalid-request` | Rejected before sending (bad endpoint, bad base URL, conflicting options, missing configuration) | no |

Use the type guards (`isApiError`, `isHttpError`, `isNetworkError`, `isTimeoutError`, `isCancelledError`, `isParseError`, `isResponseValidationError`, `isInvalidRequestError`); they also work across module instances.

```ts
try {
  await serverApi.get("/users", { schema });
} catch (error) {
  if (isHttpError(error) && error.status === 404) return notFound();
  throw error;
}
```

**Safe by default.** `error.message` is a generic, user-presentable sentence chosen from the status or kind. The backend's raw body, response headers, request headers, credentials, URLs, and stack traces are not part of the error's public surface, and `JSON.stringify(error)` (the safe `toJSON`) contains only `name`, `kind`, `message`, `status`, `code`, `requestId`, `retryable`, `retryAfterMs`, `fieldErrors`, and `problemType`. The original cause stays on `error.cause` for logging. Do not render `cause` to users.

Error bodies of at most 64 KiB are parsed, and only when the content type is JSON; HTML and plain-text error pages are ignored entirely. Parsed `application/problem+json` documents (RFC 9457, RFC 7807) expose `type` (as `problemType`), a `code` extension, field errors (the `errors` extension or the RFC 7807 `invalid-params` example, as `fieldErrors`, capped at 50 entries), and the request id. `title`, `detail`, and `instance` are deliberately **not** copied because backends often leak internals there; use an `errorAdapter` to opt in.

### Mapping a custom backend

```ts
createHttpClient({
  baseUrl: "https://legacy.example.com",
  errorAdapter: ({ status, body }) => ({
    code: isRecord(body) && typeof body.errorCode === "string" ? body.errorCode : undefined,
    fieldErrors: toFieldErrors(body),
  }),
});
```

The adapter runs for HTTP errors only and receives `{ status, headers, body }` (`body` is the parsed JSON, or `undefined` for empty, non-JSON, or oversized bodies). Its output (`message`, `code`, `fieldErrors`, `requestId`) takes precedence over the Problem Details defaults and is **trusted**, so return only text that is safe to show. An adapter that throws is not caught; its error propagates.

---

## 8. Hooks and Authentication Readiness

A client accepts four ordered, async-capable hook arrays: `beforeRequest` (per attempt; may set headers), `afterResponse` (per attempt, headers only), `beforeRetry` (observation), and `onError` (once per failed operation, observation). They are options of one client instance, **not** global interceptors: there is no registry to mutate, and a hook that throws aborts the operation with that error propagating unchanged (nothing is swallowed).

This is the extension point P8 (auth), P12 (cache), P14 (observability) use:

```ts
createHttpClient({
  baseUrl,
  hooks: {
    beforeRequest: [({ headers }) => headers.set("authorization", `Bearer ${readToken()}`)],
  },
});
```

The network layer itself implements **no** authentication, token refresh, or cookie management.

Because cached responses can be shared between users, the client **refuses** a request that asks for caching (`cache: "force-cache"` or a positive `next.revalidate`) and carries `Authorization`, `Cookie`, or `Proxy-Authorization` headers, unless `allowAuthenticatedCache: true` is set. The guard sees the headers of each attempt after `beforeRequest` hooks ran, so a hook that adds a token cannot silently make a cached request authenticated.

---

## 9. Next.js Caching

`cache`, `next.revalidate`, and `next.tags` are forwarded to the global `fetch` untouched, so Next.js request memoization, the Data Cache, and tag revalidation work as documented. Set them with a cache policy (P12) instead of writing them by hand:

```ts
import { cachePolicy } from "@/lib/cache/policies";

const products = await serverApi.get("/products", {
  query: { locale },
  schema: productsSchema,
  ...cachePolicy.public({ revalidate: "hours", tags: [productTags.all()] }),
});
const orders = await serverApi.get("/me/orders", { headers, schema, ...cachePolicy.noStore() });
```

Nothing is cached implicitly, and the client itself adds no cache abstraction: policies are plain option objects. Browsers ignore `next`. Tag naming, isolation rules, and revalidation helpers: [Performance & Caching Guide](./performance-caching.md).

---

## 10. Service Layer Conventions

- **A feature owns its endpoints.** Put request functions in `src/features/<feature>/api/`, named by what they return: `list-users.server.ts`, `get-user.server.ts` (server) or `create-user.client.ts` (browser). The `.server.ts` suffix is a convention; the real guard is `import "server-only"` (or the `serverApi` import, which carries it).
- **Functions, not classes.** Export plain async functions that accept typed inputs, call `serverApi`/`clientApi` with a `schema`, and return domain types. Keep Zod schemas in `src/features/<feature>/schemas/`.
- **Components never call `fetch` or build URLs.** They call the feature functions.
- **Cross-feature code** goes to `src/services/` (only when truly shared). Features never import other features.
- **Route Handlers stay thin**: parse input, call a feature function, map `ApiError` to a response. This guide does not add a BFF or proxy; do not forward arbitrary user-provided URLs.
- **Error mapping** belongs at the edge: Server Components let unexpected errors reach `error.tsx`; Server Actions map `ApiError` to form state (`fieldErrors`) and a safe message.

---

## 11. Testing

Contract tests live in `quality-fixtures/api-*.test.mjs` and run with the Node.js test runner (`pnpm test:api`, also part of `pnpm check:architecture` and CI). They need no extra dependencies:

- `api-client.test.mjs` injects a fake `fetch` and covers URL building, headers, bodies, parsing, validation, errors, retry, timeout, cancellation, hooks, and immutability.
- `api-http.test.mjs` runs a real local HTTP server (statuses, `Retry-After`, delays, aborted connections, 204/HEAD/invalid JSON) to check behavior with the real `fetch`.
- `api-types.test.mjs` type-checks a fixture with the TypeScript compiler API (inference with and without `schema`, and `@ts-expect-error` cases).
- `api-boundaries.test.mjs` asserts structure: no barrels, no forbidden imports, optional environment contracts, `.env.example`.

For application tests, inject a fake through `createHttpClient({ baseUrl, fetch })`. MSW and component tests arrive with P13.

---

## 12. Playground Demonstration

The generated playground (never a standalone app) has `/showcase/networking`: success, loading, empty, validation error, server error, timeout, retry (with a retry log), non-retried `POST`, runtime response validation, cancellation, and a server-rendered request through `serverApi`. The fixture backend is `/api/playground/[scenario]`. Both are in `playground-overlay/` and are absent from generated apps (asserted by `pnpm validate:standalone`). To see the server section, run the playground with `API_BASE_URL=http://localhost:3000/api/playground`.

---

## 13. Out of Scope and Future Modules

| Module | Interaction with this layer |
| :--- | :--- |
| `query` (P7, delivered) | Query functions call `clientApi`/`serverApi` through feature API objects; `ApiError.retryable` drives TanStack Query's retry policy (`src/lib/query/retry.ts`), and the HTTP clients keep retries off so the layers never multiply. The layer imports nothing from it (ESLint-enforced). See the [State Management Guide](./state-management.md). |
| `auth` (P8, delivered) | Wraps `HttpClient` on the server (`src/lib/auth/server/api.ts`, `src/lib/auth/adapters/rest-adapter.ts`) to attach server-only credentials, coordinate single-flight token refresh, and replay safe `GET`/`HEAD` requests at most once without enabling P6 retries. `src/lib/api/*` itself imports nothing from auth. See the [Authentication & Authorization Guide](./authentication.md). |
| Forms (P9) | Maps `ApiError.fieldErrors` to form errors. |
| Caching (P12, delivered) | `cachePolicy.public`/`noStore` (`src/lib/cache/policies.ts`) produce the pass-through `cache`/`next` options, `defineCacheTags` standardizes tag names, and `src/lib/cache/revalidate.server.ts` wraps `revalidateTag`/`updateTag`/`revalidatePath`. The credential guard above still refuses cached credentialed requests. See the [Performance & Caching Guide](./performance-caching.md). |
| Observability (P14) | Uses `beforeRetry`/`onError` hooks and `requestId`. |
| OpenAPI (`openapi` module) | Generated types become the generic argument or a schema source; not implemented in P6. |

Not provided: axios, TanStack Query, Zustand, authentication, token refresh, BFF/proxy routes, OpenAPI code generation, global interceptors, and upload progress (use `XMLHttpRequest` for that).
