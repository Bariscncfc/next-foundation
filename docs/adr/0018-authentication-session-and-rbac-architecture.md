# ADR-0018: Authentication, Server-Mediated Sessions, and RBAC Architecture

## Status

Accepted (Verified in P8). The `AuthProvider` cache guard lifecycle was corrected in P9: the guard is created and disposed in one effect, never during render ([ADR-0019](./0019-forms-and-data-table-architecture.md), context item 8 and decision 17).

## Context

`P8` turns the backend-independent direction of [ADR-0007](./0007-backend-independent-authentication.md) into concrete runtime primitives in `templates/base` on Next.js `16.4.6`, React `19.3.1`, TanStack Query `v5`, Zustand `v5`, and TypeScript `6.0.3`. Key engineering and security constraints surfaced during implementation:

1. **Browser-accessible tokens fail under XSS and break SSR:** Storing access or refresh tokens in `localStorage`, `sessionStorage`, JS-readable cookies, Zustand, or TanStack Query exposes credentials to any script gadget and makes server-first rendering impossible without client waterfalls.
2. **Next.js 16 Server Components have read-only cookies:** During RSC rendering, `await cookies()` can read request cookies, whereas `cookies().set()` and `cookies().delete()` throw unless invoked inside a **Server Action** or **Route Handler**. A naive `getSession()` that rotates single-use refresh tokens inside an RSC would burn the refresh token upstream while failing to persist the new cookie to the browser.
3. **Signed-only token cookies leak bearer credentials to the browser:** Base64-encoding + HMAC-signing a token-backed session cookie prevents tampering, yet still exposes embedded upstream `accessToken`/`refreshToken` values in plaintext to proxies, browser devtools extensions, or shoulder-surfing logs.
4. **Concurrent expired-token requests stampede upstream refresh endpoints:** When a dashboard fires several parallel requests as an access token expires, uncoordinated callers race on refresh token rotation and trigger false token-reuse lockouts.
5. **Cross-user client cache leakage:** A singleton browser `QueryClient` retains cached entries across client-side navigations unless private entries are keyed by user/tenant identity, purged on auth transitions, and guarded against late-resolving in-flight promises started by the previous user.
6. **Zero-dependency discipline:** Cryptographic primitives (`HKDF-SHA256`, `AES-256-GCM`, `HMAC-SHA256`, `timingSafeEqual`, CSPRNG `randomBytes`) are built natively into Node.js `>=24.11.0` (`node:crypto`), avoiding third-party JWT/crypto packages in `templates/base`.

## Decision

1. **Zero new npm dependencies.** All session encryption, HMAC signing, constant-time verification, and CSPRNG token generation use `node:crypto` inside `server-only` modules.
2. **Backend-independent `AuthAdapter` + REST reference adapter.** `src/lib/auth/contracts.ts` defines `AuthAdapter` (`authenticate`, `getSession`, `refreshSession`, `logout`) and `SessionStore`. `createRestAuthAdapter` (`src/lib/auth/adapters/rest-adapter.ts`) implements the contract over P6's `HttpClient` (`retry: false`, `redirect: "error"`, `cache: "no-store"`, Zod validation, normalized `AuthenticationError`).
3. **Strict `Session` vs `PublicSession` boundary.** Server modules (`src/lib/auth/server/*`, guarded by `import "server-only"`) operate on `Session` (including internal `id` and optional `credentials`). Client providers, hooks, and serialized RSC props receive only `PublicSession` (`{ user, expiresAt }`) produced by `toPublicSession()` via an explicit field allowlist.
4. **Two cookie strategies with AEAD encryption and 4 KB guard.**
   - `opaque` (default): stores only a compact session handle (`id`, `expiresAt`), optionally `HMAC-SHA256`-signed when `AUTH_SECRET` is configured.
   - `token`: derives a dedicated 256-bit key via `HKDF-SHA256` from `AUTH_SECRET` and seals the session envelope with `AES-256-GCM` (`v1.<iv>.<ciphertext>.<tag>`), binding `<cookieName>` in Additional Authenticated Data (`AAD`) to defeat cookie-swapping attacks and enforcing `MAX_COOKIE_VALUE_BYTES = 3800` (`kind: "session-too-large"`).
   - Cookies use `__Host-nf_session` and `__Host-nf_csrf` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`) in production and `nf_session` / `nf_csrf` on local HTTP development (`isProduction: true` with `secure: false` throws immediately).
5. **RSC vs mutation refresh split + single-flight coordinator.**
   - `resolveSession` memoizes session resolution per request via `React.cache()`.
   - RSC callers (`allowCookieMutation: false`, `serverAuthenticatedApi`) read and verify sessions without mutating cookies.
   - Server Actions and Route Handlers (`allowCookieMutation: true`, `mutableAuthenticatedApi`) coordinate concurrent refreshes through `createRefreshCoordinator` (single-flight per `session.id`, ref-counted `AbortSignal`, logout/replacement tombstones) and replay safe `GET`/`HEAD` requests at most once; unsafe mutations (`POST`/`PUT`/`PATCH`/`DELETE`) never auto-replay unless `allowAuthReplay: true` (with `Idempotency-Key` required for `POST`/`PATCH`).
6. **Defense-in-depth CSRF & safe redirects.** Cookie-authenticated mutations require `POST`/`PUT`/`PATCH`/`DELETE`, reject `Sec-Fetch-Site: cross-site`, verify `Origin`/`Referer` against the request origin + `AUTH_TRUSTED_ORIGINS` (honoring forwarded headers only when `AUTH_TRUST_PROXY=true`), and verify a session-bound `HMAC-SHA256` double-submit token (`x-csrf-token`). `sanitizeRedirectPath` enforces internal `/` paths and blocks open-redirect, backslash, control-char, encoded-slash, dot-segment, and `/login` loop vectors.
7. **Deny-by-default RBAC & decoupled `auth` / `rbac` surfaces.** Pure predicates (`src/lib/auth/permissions.ts`), server guards (`src/lib/auth/server/authorization.ts`), route helpers (`route-access.ts`), navigation filtering (`navigation.ts`), client hooks (`use-auth.ts`), and presentational UX guards (`src/components/shared/auth/*`) deny unknown or empty role/permission sets by default and keep `auth` usable with empty `roles`/`permissions` so `P16` can extract `modules/auth` and `modules/rbac` cleanly.
8. **User/tenant-isolated TanStack Query cache.** `scopedQueryKey` scopes private query keys by `{ userId, tenantId }`; `clearPrivateQueryCache` purges all non-public queries on logout, expiry, or user switch while preserving `meta: { authScope: "public" }`; `createAuthCacheGuard` tracks monotonic identity epochs and evicts late-resolving stale in-flight writes.
9. **Tooling & test enforcement.** ESLint blocks client imports of `/server/`, server imports in isomorphic/client auth modules, and auth imports inside layouts or Zustand stores (7 lint fixtures). `pnpm test:auth` adds 41 Node-runner tests wired into `pnpm check:architecture`, GitHub Actions CI, and `pnpm validate:standalone`. Interactive showcase routes live only in `playground-overlay/`.

## Alternatives Considered

1. **Bundle Auth.js, Better Auth, or Clerk in `templates/base`:** Rejected per [ADR-0007](./0007-backend-independent-authentication.md); couples generated apps to third-party auth schemas/SDKs and breaks teams integrating existing enterprise REST/OIDC backends.
2. **Store JWTs in `localStorage` and attach `Authorization` in `clientApi`:** Rejected; vulnerable to full credential theft on any XSS vector and incompatible with server-rendered protected routes.
3. **Rely on Next.js 16 `proxy.ts` as the primary auth/RBAC gate:** Rejected; `proxy.ts` should stay fast and cookie-presence-only rather than becoming a single point of failure or adding upstream session latency to every route transition.
4. **Add `jose` for JWE cookie encryption:** Rejected for `P8`; Node 24's built-in `node:crypto` provides audited `HKDF-SHA256` + `AES-256-GCM` AEAD and `HMAC-SHA256` with zero supply-chain footprint. Projects validating third-party asymmetric JWKS (`RS256`/`ES256`) inside a custom OIDC adapter can install `jose` in that adapter.
5. **Unconditional `queryClient.clear()` on logout:** Simpler, but needlessly drops explicitly public reference data (`meta: { authScope: "public" }`) and still requires an epoch guard against late in-flight promises that resolve *after* `clear()` returns. Combining default-private purging (`clearPrivateQueryCache`) with `createAuthCacheGuard` solves both.

## Consequences

- `templates/base` gains a complete, zero-dependency, vendor-neutral auth and RBAC foundation (`src/lib/auth/*`, `AuthProvider`, `useAuth`, presentational guards, optional `AUTH_*` server env vars) while `/` remains statically prerendered when auth is unused.
- [ADR-0007](./0007-backend-independent-authentication.md) adapter ergonomics and Next.js 16 async `cookies()`/`headers()` integration are now empirically verified across unit tests, standalone template builds, and development/production browser checks.
- `P9` (`features/users`, forms, data tables) and `P11` (CSP, security headers, rate-limit hooks) can build directly on `requireSession`, `requirePermission`, `authorizeRouteHandler`, `verifyCsrfRequest`, and `sanitizeRedirectPath`.

## Trade-offs

- **Process-local single-flight refresh:** `createRefreshCoordinator` coalesces concurrent refreshes per Node.js process, not across separate containers or serverless instances; upstream backends rotating single-use refresh tokens across multiple Next.js replicas should configure a short reuse grace window or use an `opaque` server-side `SessionStore`.
- **RSC read-only cookie model:** When an access token expires between navigations, a Server Component cannot silently write rotated cookies during render; apps either refresh proactively/reactively through a `POST` Route Handler or redirect cleanly to re-authenticate.
- **4 KB cookie limit in `token` mode:** `AES-256-GCM` sealed cookies cap at `3,800` bytes; applications with oversized upstream JWT claims must use `opaque` sessions + a server `SessionStore` rather than cookie-stuffed tokens.
- **Base template carries auth files until `P16`:** Just as `P4`–`P7` live in `templates/base` prior to modular extraction, `src/lib/auth/*` and `src/components/shared/auth/*` reside in `templates/base` until `P16` splits `modules/auth` and `modules/rbac`. Zero runtime overhead or required env vars affect apps that do not mount `AuthProvider` or call `session.ts`.
