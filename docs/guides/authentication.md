# Authentication & Authorization Guide

This guide documents the authentication, session, RBAC, CSRF, and client-cache isolation architecture implemented in `templates/base` (`P8`, [ADR-0007](../adr/0007-backend-independent-authentication.md), [ADR-0018](../adr/0018-authentication-session-and-rbac-architecture.md)).

Next Foundation treats Next.js as a **backend-independent, server-first session consumer and coordinator**—not an identity provider, password database, or vendor SDK wrapper.

---

## 1. Architecture & Trust Model

```text
Browser (HttpOnly Cookie + PublicSession only)
  │  Cookie: __Host-nf_session (HttpOnly, Secure, SameSite=Lax, Path=/)
  │  Header: x-csrf-token (mutations) + Origin / Sec-Fetch-Site
  ▼
Next.js Server Boundary (RSC / Server Actions / Route Handlers)
  ├── src/lib/auth/server/session.ts       (Request-memoized getSession / requireSession / login / logout)
  ├── src/lib/auth/server/authorization.ts (Deny-by-default requireRole / requirePermission)
  ├── src/lib/auth/server/refresh.ts       (Single-flight refresh coordinator + logout tombstones)
  └── src/lib/auth/server/api.ts           (serverAuthenticatedApi / mutableAuthenticatedApi)
        │  Authorization: Bearer <accessToken> or opaque session handle (server-only)
        ▼
External Backend / Identity Gateway (via AuthAdapter, e.g. createRestAuthAdapter)
```

### Non-Negotiable Security Invariants

1. **Zero tokens in browser storage or client state:** Raw access tokens, refresh tokens, opaque session handles, and signing/encryption secrets never leave `server-only` modules (`src/lib/auth/server/*`). They are never written to `localStorage`, `sessionStorage`, non-`HttpOnly` cookies, Zustand stores, or TanStack Query caches.
2. **Public vs server session split:** Server code operates on `Session` (`id`, `user`, `expiresAt`, optional `credentials`). Client code receives only `PublicSession` (`{ user, expiresAt }`), produced by `toPublicSession(session)` with an explicit field allowlist.
3. **Server-enforced authorization:** `<AuthGuard>`, `<GuestGuard>`, `<RoleGuard>`, `<PermissionGuard>`, and `filterNavigationByAccess()` are **UX helpers only**. Real authorization happens on the server in Server Components, Server Actions, Route Handlers, and your backend API.
4. **Preliminary-only `proxy.ts`:** Next.js 16 `proxy.ts` (`evaluateAuthProxyRequest`) performs fast cookie-presence redirects only and never acts as the sole security gate.

---

## 2. Directory & Module Map

```text
src/
├── app/
│   └── login/page.tsx                # Guest login (or `app/[locale]/login` when i18n is selected)
├── config/
│   └── env.server.ts                 # Optional AUTH_* server-only variables (`server-only`)
├── types/
│   └── navigation.ts                 # NavAccessRequirement (`requireAuth`, `roles`, `permissions`)
├── lib/
│   └── auth/
│       ├── types.ts                  # Role, Permission, AuthUser, Session, PublicSession, AuthStatus
│       ├── errors.ts                 # AuthenticationError + kind guards + normalizeAdapterError
│       ├── contracts.ts              # AuthAdapter, SessionStore, Login/Logout/Refresh contracts
│       ├── login-page.ts             # Shared guest-page returnTo helpers
│       ├── permissions.ts            # Pure deny-by-default role/permission predicates
│       ├── redirects.ts              # sanitizeRedirectPath & buildLoginRedirectUrl
│       ├── navigation.ts             # canViewNavEntry & filterNavigationByAccess
│       ├── adapters/
│       │   └── rest-adapter.ts       # Reference REST AuthAdapter over P6 HttpClient
│       ├── client/
│       │   ├── auth-context.ts       # Typed React context contract
│       │   └── query-isolation.ts    # User/tenant-scoped keys, epoch cache guard, private purge
│       └── server/                   # Every file starts with `import "server-only"`
│           ├── actions.ts            # loginAction / logoutAction / refreshSessionAction
│           ├── auth-provider-actions.ts # authProviderActions map for AuthProvider
│           ├── session-codec.ts      # HKDF-SHA256 + AES-256-GCM AEAD & HMAC-SHA256 codecs
│           ├── cookies.ts            # __Host-nf_session / nf_session cookie attributes & I/O
│           ├── csrf.ts               # Origin, Sec-Fetch-Site, method, and HMAC CSRF checks
│           ├── refresh.ts            # Single-flight token refresh & rotation coordinator
│           ├── session.ts            # Request-memoized session resolution, login, logout
│           ├── authorization.ts      # Server RBAC & permission guards
│           ├── route-access.ts       # Page/handler/proxy route protection helpers
│           └── api.ts                # Authenticated server HTTP client wrapper over P6
├── providers/
│   └── auth-provider.tsx             # Scoped Client Component AuthProvider
├── hooks/
│   └── use-auth.ts                   # useAuth, useSession, usePermission, useRole
└── components/
    └── shared/
        └── auth/                     # LoginForm, AuthGuard, GuestGuard (+ RBAC guards)
```

Notice there are **no internal `index.ts` barrel files** inside `src/lib/auth/` or `src/components/shared/auth/`—import directly from the specific module so bundler server/client boundaries stay unambiguous.

---

## 3. Implementing or Replacing `AuthAdapter`

Application features and RBAC guards depend only on `Session`, `PublicSession`, and `AuthUser`—never on a vendor SDK. Backend integration is isolated behind `AuthAdapter` (`src/lib/auth/contracts.ts`):

```ts
export interface AuthAdapter<TCredentials = LoginInput> {
  readonly name: string;
  readonly capabilities?: AuthAdapterCapabilities;
  authenticate?(input: TCredentials, options?: AuthRequestOptions): Promise<AuthenticationResult>;
  getSession(
    input: SessionLookupInput,
    options?: AuthRequestOptions,
  ): Promise<SessionVerificationResult | null>;
  refreshSession?(
    input: RefreshInput,
    options?: AuthRequestOptions,
  ): Promise<SessionVerificationResult | null>;
  logout?(input: LogoutInput, options?: AuthRequestOptions): Promise<LogoutResult>;
}
```

### Connecting to an External REST Backend

`createRestAuthAdapter` (`src/lib/auth/adapters/rest-adapter.ts`) wraps P6's `createHttpClient` with `retry: false`, `redirect: "error"`, `cache: "no-store"`, `AbortSignal` propagation, Zod response validation, and normalized `AuthenticationError` mapping:

```ts
import "server-only";

import { serverEnv } from "@/config/env.server";
import { createHttpClient } from "@/lib/api/http-client";
import { createRestAuthAdapter } from "@/lib/auth/adapters/rest-adapter";
import { createNextAuthRuntime } from "@/lib/auth/server/session";

const authHttp = createHttpClient({
  baseUrl: serverEnv.AUTH_API_BASE_URL ?? serverEnv.API_BASE_URL,
  timeoutMs: 10_000,
  retry: false,
});

export const authAdapter = createRestAuthAdapter({
  client: authHttp,
  endpoints: {
    login: "/v1/auth/login",
    session: "/v1/auth/me",
    refresh: "/v1/auth/refresh",
    logout: "/v1/auth/logout",
  },
  // Optional: customize wire DTO -> Session mapping if your backend differs from the default schema
});

export const auth = createNextAuthRuntime({
  adapter: authAdapter,
  strategy: serverEnv.AUTH_SESSION_STRATEGY ?? "opaque",
  secret: serverEnv.AUTH_SECRET,
});
```

Replacing REST with an OIDC BFF, Keycloak, Cognito, or custom gRPC gateway means implementing those four methods on `AuthAdapter`—zero edits in route guards, hooks, UI components, or feature slices.

---

## 4. Session Strategies & Cookie Architecture

Two server-managed session strategies are supported out of the box:

| Strategy | Cookie Payload | Cryptographic Protection | Best For |
| :--- | :--- | :--- | :--- |
| **`opaque` (default)** | Short random session handle (`id` + `expiresAt`), optionally signed | Constant-time `HMAC-SHA256` (`v1.<payload>.<mac>`) when `AUTH_SECRET` is set | Backends that maintain a server-side session store (Redis/SQL/BFF) |
| **`token`** | Sealed JSON envelope (`id`, `user`, `expiresAt`, `credentials`) | `HKDF-SHA256` key derivation + `AES-256-GCM` AEAD (`v1.<iv>.<ciphertext>.<tag>`) bound via AAD to `v1:<cookieName>` | Backends issuing short-lived access + refresh tokens without shared Next.js DB storage |

### The 4 KB Browser Cookie Ceiling

Browsers silently drop cookies larger than ~4,096 bytes (including name and attributes). `sealSessionCookie` enforces `MAX_COOKIE_VALUE_BYTES = 3800` and throws `AuthenticationError` (`kind: "session-too-large"`) deterministically rather than failing silently in production.

If an identity provider issues large enterprise JWTs (for example 50+ SAML/AD group claims or multi-KB access tokens), **do not stuff them into cookies**: use `strategy: "opaque"` with an external `SessionStore` (such as Redis) keyed by the compact opaque session ID.

### Cookie Attributes: Production `__Host-` vs Local HTTP

`resolveAuthCookieConfig` (`src/lib/auth/server/cookies.ts`) sets hardened attributes:

| Environment | Session Cookie | CSRF Cookie | Attributes |
| :--- | :--- | :--- | :--- |
| **Production (`HTTPS`)** | `__Host-nf_session` | `__Host-nf_csrf` | `HttpOnly; Secure; SameSite=Lax; Path=/` (no `Domain`, host-only) |
| **Local Dev (`HTTP localhost`)** | `nf_session` | `nf_csrf` | `HttpOnly; SameSite=Lax; Path=/` (`Secure=false` allowed **only** outside production) |

- Calling `resolveAuthCookieConfig({ isProduction: true, secure: false })` throws immediately—production never downgrades to insecure cookies.
- Corrupted, expired, tampered, wrong-key, or cookie-swapped (`AAD` mismatch) cookies never crash rendering: the server treats the request as `"unauthenticated"` and clears the invalid cookie when cookie mutation is available.

---

## 5. Login UI, Logout & Remote Revocation

### Generated login surface (`AUTH-DX-001`)

Installing `auth` ships a minimal, backend-independent login flow:

| Artifact | Role |
| :--- | :--- |
| `src/app/login/page.tsx` (or `src/app/[locale]/login` with `i18n`) | Guest page; redirects authenticated visitors; mounts `AuthProvider` with Server Actions |
| `src/components/shared/auth/login-form.tsx` | Presentational credential form (`ui` primitives; optional label overrides for i18n) |
| `src/lib/auth/server/actions.ts` | `loginAction` / `logoutAction` / `refreshSessionAction` |
| `src/lib/auth/server/auth-provider-actions.ts` | `authProviderActions` map for `AuthProvider` |

Optional modules enhance the same targets without becoming requirements: `layouts` wraps the page in `AuthLayout`; `i18n` localizes the route and `auth.login.*` messages; `forms` remains compatible (the shipped form stays on `ui` inputs so shared-layer boundaries hold); `rbac` continues to own server route-access helpers.

Wire `authProviderActions` into any authenticated layout that mounts `AuthProvider`. Configure `AUTH_API_BASE_URL` (or `API_BASE_URL`) and your `AuthAdapter`—no fixtures or hardcoded credentials are generated.

### Login (`loginWithCredentials` / Server Actions)

1. Verify trusted origin (`verifyTrustedOrigin`) on the Server Action / Route Handler request.
2. Authenticate credentials via `adapter.login()`. Upstream `400`/`401`/`403`/`404`/`422` login failures normalize to uniform `AuthenticationError` (`kind: "invalid-credentials"`, safe message `"Invalid credentials."`) so responses never leak whether an email exists.
3. Generate a fresh session identifier (preventing session fixation), seal or sign the session cookie, issue a session-bound HMAC CSRF cookie, and set `Cache-Control: private, no-store, max-age=0`.
4. Redirect only through `sanitizeRedirectPath(returnTo)`.

### Logout (`logoutSession` / Server Actions)

1. Reject `GET` logout endpoints (`405 Method Not Allowed`) so `<img src="/api/auth/logout">` or link prefetching can never sign users out.
2. Verify `Origin`/`Sec-Fetch-Site` and double-submit `x-csrf-token` (`verifyCsrfRequest`) when a CSRF token is required.
3. Mark the session ID in the refresh coordinator tombstone set (`invalidateSession`) so an in-flight refresh from before logout can never re-persist credentials.
4. Clear local session and CSRF cookies **even if remote backend revocation fails** (`remoteRevoked: false` is reported in `LogoutOperationResult` for structured logging without trapping the user in a broken signed-in state).

---

## 6. Refresh Lifecycle & RSC Read-Only Cookie Constraints

### Single-Flight Refresh Coordinator (`src/lib/auth/server/refresh.ts`)

When multiple concurrent requests detect an expired access token for the same `session.id`, `createRefreshCoordinator` coalesces them into **one** `adapter.refreshSession()` call:

- Keyed by internal `session.id` (never shared across users), bounded by `maxConcurrentSessions` and `maxWaitersPerSession`.
- Reference-counted `AbortSignal`: an individual caller cancelling detaches only that waiter; the underlying upstream refresh aborts only if **all** waiters abort.
- Supports refresh token rotation (`credentials.refreshToken` replaced atomically) and tombstoning (`invalidateSession`) on logout or session replacement.

### Multi-Instance / Serverless Deployment Note

`createRefreshCoordinator` deduplicates concurrent refreshes **within one Node.js process**. In multi-replica containers or serverless functions, two requests hitting different instances simultaneously can still race on single-use refresh token rotation. Your upstream token issuer should allow a short refresh-token reuse grace window (typically 5–10 seconds) or distributed locking when strict rotation is enabled.

### Why RSC Cannot Persist Refreshed Cookies

In Next.js 16 App Router, **React Server Components cannot call `cookies().set(...)` or `cookies().delete(...)` during render**—cookie mutations are only permitted inside **Server Actions** and **Route Handlers**.

Next Foundation handles this architectural constraint explicitly:

- **In Server Actions & Route Handlers (`allowCookieMutation: true`, `mutableAuthenticatedApi`):** Expired credentials refresh automatically, persist updated cookies on the outgoing response, and replay safe `GET`/`HEAD` requests at most once.
- **In Server Components (`allowCookieMutation: false`, `serverAuthenticatedApi`):** `resolveSession()` resolves existing valid sessions and memoizes per request via `React.cache()`. If the session or access token cannot be used without persisting rotated credentials, it fails cleanly as unauthenticated (`requireSession()` redirects to login) rather than performing unpersisted refresh token rotations on every render.
- **Client-initiated silent refresh:** Client code calls a dedicated `POST` refresh Route Handler (or `useAuth().refreshSession()`), where cookies **can** be rotated and persisted before retrying queries.

### Authenticated Server API Wrapper (`src/lib/auth/server/api.ts`)

- Wraps P6's `HttpClient` without modifying `src/lib/api/*` internals.
- Attaches `Authorization: Bearer <accessToken>` on the server only and forces safe `cache: "no-store"` defaults.
- **Never** combines P6's `retry` with auth replay (`1` refresh + at most `1` replay for `GET`/`HEAD`).
- **Unsafe mutations (`POST`, `PUT`, `PATCH`, `DELETE`) never auto-replay** after `401` unless the caller explicitly sets `allowAuthReplay: true` (and provides an `Idempotency-Key` header on `POST`/`PATCH`).

---

## 7. Server Authorization, RBAC & Route Protection

### Roles vs Permissions vs Object-Level Authorization

- **Roles (`Role`):** Coarse-grained organizational groupings (`"admin"`, `"editor"`, `"viewer"`).
- **Permissions (`Permission`):** Fine-grained capability strings (`"projects:read"`, `"projects:write"`, `"billing:manage"`). Prefer checking permissions over hardcoding role names in features.
- **Deny-by-default (`src/lib/auth/permissions.ts`):** Unauthenticated users, unknown roles/permissions, and empty required arrays (`hasAnyRole(user, [])`, `hasAllPermissions(user, [])`) **always return `false`**. No implicit `*` wildcards exist.
- **Backend object/row-level authorization remains mandatory:** Passing `requirePermission("projects:write")` in Next.js proves the caller holds that capability, **not** that they own `projectId = "prj_123"` in another tenant. Your backend API/DAL must still enforce tenant and resource ownership on every query and mutation.

### Protecting Server Components, Server Actions, and Route Handlers

```ts
// 1. Protected Server Component page
import { ForbiddenState } from "@/components/shared/feedback/forbidden-state";
import { protectAuthorizedPage } from "@/lib/auth/server/route-access";

export default async function AdminAuditPage() {
  const access = await protectAuthorizedPage({
    currentPath: "/admin/audit",
    loginPath: "/login",
    policy: { permissions: ["audit:read"] },
  });

  if (!access.authorized) {
    // Authenticated user lacks permission -> render 403 UI (never redirect back to /login!)
    return <ForbiddenState />;
  }

  return <AuditDashboard user={access.session.user} />;
}
```

```ts
// 2. Protected Route Handler
import { NextResponse } from "next/server";

import { authorizeRouteHandler } from "@/lib/auth/server/route-access";

export async function POST(request: Request) {
  const gate = await authorizeRouteHandler(request, {
    mutation: true,
    csrf: true,
    policy: { permissions: ["audit:read"] },
  });
  if (!gate.authorized) return gate.response; // 401, 403, or 405 with private, no-store headers

  return NextResponse.json({ ok: true });
}
```

### Next.js 16 `proxy.ts` Limitations

If you create `src/proxy.ts`, call `evaluateAuthProxyRequest(request, { protectedPrefixes: ["/dashboard"] })`:
- It inspects **only** cookie presence (`__Host-nf_session` / `nf_session`) with zero network calls, zero database reads, and zero decryption overhead.
- It automatically skips `/_next`, `/api`, `favicon.ico`, and static assets, and never redirects `/login` to `/login`.
- Every protected page, Server Action, and Route Handler **must** still call `requireSession()` / `authorizeRouteHandler()` because a stale or revoked cookie passes a presence check.

---

## 8. Client Auth Context, Presentational Guards & Navigation

### Scoped `AuthProvider` (`src/providers/auth-provider.tsx`)

`AuthProvider` is **not** mounted globally in the root `src/app/layout.tsx` unless your entire app requires session bootstrap—keeping public routes (`/`) statically prerenderable. Mount it in authenticated or hybrid segment layouts (and on `/login`), hydrated from server `getClientAuthBootstrap()` and wired to Server Actions:

```tsx
import { authProviderActions } from "@/lib/auth/server/auth-provider-actions";
import { getClientAuthBootstrap } from "@/lib/auth/server/session";
import { AuthProvider } from "@/providers/auth-provider";

const bootstrap = await getClientAuthBootstrap();
// bootstrap = { initialSession, initialError, needsRefresh }

return (
  <AuthProvider
    initialSession={bootstrap.initialSession}
    initialError={bootstrap.initialError}
    needsInitialRefresh={bootstrap.needsRefresh}
    actions={authProviderActions}
    navigateOnAuthChange
  >
    {children}
  </AuthProvider>
);
```

### Client Hooks (`src/hooks/use-auth.ts`)

- `useAuth()` — `{ status, session, user, isAuthenticated, csrfToken, signOut, refreshSession, replaceSession }`
- `useSession()` — `{ status, session, isAuthenticated }`
- `usePermission("projects:write")` or `usePermission(["projects:write", "billing:manage"], { match: "all" })`
- `useRole("admin")` or `useRole(["admin", "editor"], { match: "any" })`

### Presentational UX Guards (`src/components/shared/auth/*`)

- `<AuthGuard fallback={...} loadingFallback={...}>`
- `<GuestGuard fallback={...}>`
- `<PermissionGuard permission="projects:write" fallback={...}>`
- `<RoleGuard role="admin" fallback={...}>`

> **Security Warning:** Client guards only toggle React subtrees in the browser. Never place secret data inside `<PermissionGuard>` props expecting unauthorized users not to inspect it in the network payload—gate sensitive data in a Server Component before serialization.

### Permission-Filtered Navigation (`src/lib/auth/navigation.ts`)

`NavItem` and `NavGroup` (`src/types/navigation.ts`) accept an optional `access?: NavAccessRequirement` field (`requireAuth`, `roles`, `roleMatch`, `permissions`, `permissionMatch`). Pass navigation through `filterNavigationByAccess(groups, session?.user ?? null)` in a Server Component before rendering `<DashboardLayout>` so unauthorized links, empty collapsible parents, and empty groups are pruned cleanly without mutating the source config.

---

## 9. TanStack Query & Client State Isolation

Authenticated browser caches must never leak User A's (or Tenant A's) data to User B after logout, account switching, or session expiration (`src/lib/auth/client/query-isolation.ts`):

1. **Identity-scoped query keys (`scopedQueryKey`):** Prepends `{ scope: "auth-scope", userId, tenantId }` to private feature query keys so two users or tenants never collide on the same cache entry.
2. **Immediate private cache purge (`clearPrivateQueryCache`):** Cancels in-flight private queries and removes every cached query **except** entries explicitly marked `meta: { authScope: "public" }`.
3. **Epoch & stale in-flight write guard (`createAuthCacheGuard`):** Tracks in-flight query hashes at the moment an identity transition occurs and subscribes to `QueryCache`. Even if a custom `queryFn` ignores `AbortSignal` and resolves after logout or user switch, the late write from the previous epoch is immediately evicted so User A's response can never populate the cache under User B or guest state. The guard subscribes as soon as it is created, so create it in an effect and dispose it in that effect's cleanup (as `AuthProvider` does), never in `useMemo` or `useState`: React can discard a render without cleanup. A new guard removes every private entry not tagged with the active identity. Use `scopedQueryKey` for all private data; an untagged entry can render for one commit before that sweep ([ADR-0019](../adr/0019-forms-and-data-table-architecture.md)).
4. **Targeted purge vs full `queryClient.clear()`:** By default, `AuthProvider` purges all private queries while keeping `meta: { authScope: "public" }` entries intact. If an application prefers wiping public caches too on logout, call `queryClient.clear()` directly in an `onIdentityChange` callback.
5. **Zustand isolation:** ESLint forbids Zustand stores from importing `@/lib/auth/*`, `@/providers/auth-provider`, or `@/hooks/use-auth`. Reset transient UI selection stores via `AuthProvider`'s `onIdentityChange` callback on logout/user switch.

---

## 10. CSRF & Redirect Security

### CSRF Model (`src/lib/auth/server/csrf.ts`)

Cookie-authenticated mutations combine four defense-in-depth checks via `verifyCsrfRequest`:

1. **HTTP Method Enforcement:** `GET`, `HEAD`, and `OPTIONS` are rejected (`405`).
2. **Fetch Metadata (`Sec-Fetch-Site`):** Requests carrying `Sec-Fetch-Site: cross-site` are rejected immediately (`403`).
3. **Trusted `Origin` / `Referer` Verification:** Matches request origin against exact host/origin (`AUTH_TRUSTED_ORIGINS` allowlist supported; `X-Forwarded-Host`/`X-Forwarded-Proto` honored **only** when `AUTH_TRUST_PROXY=true`).
4. **Session-Bound Double-Submit CSRF Token:** `x-csrf-token` header is compared in constant time (`timingSafeEqual`) against both the `__Host-nf_csrf` cookie and an `HMAC-SHA256` signature bound to the active `session.id`.

### Safe Redirect Sanitization (`src/lib/auth/redirects.ts`)

`sanitizeRedirectPath(candidate, options)` accepts **only** internal relative paths starting with a single `/` and rejects:
- External URLs (`https://evil.example`, `http://...`), schemes (`javascript:`, `data:`, `vbscript:`), and protocol-relative URLs (`//evil.example`).
- Backslashes (`\`), control characters / CRLF (`\r`, `\n`, `\0`), single or double URL-encoded leading slashes/backslashes (`/%2f`, `/%252f`, `/%5c`), and dot-traversal segments (`/..`, `/foo/../bar`).
- Login/logout redirect loops (`/login`, `/logout`), falling back to `"/dashboard"` (or caller-provided `fallback`).

---

## 11. Environment Configuration

All auth environment variables in `src/config/env.server.ts` are **server-only** and **optional** when auth is unused, so `templates/base` builds and runs cleanly with zero `.env` configuration:

| Variable | Values / Format | Purpose |
| :--- | :--- | :--- |
| `AUTH_API_BASE_URL` | `http(s)://...` | Upstream auth service base URL (falls back to `API_BASE_URL` when omitted) |
| `AUTH_SESSION_STRATEGY` | `opaque` \| `token` | Cookie strategy (`opaque` handle vs AES-256-GCM sealed `token` payload) |
| `AUTH_SECRET` | `>= 32` characters | High-entropy secret for HKDF/AES-256-GCM cookie encryption, opaque HMAC signing, and CSRF binding. **Required** when `AUTH_SESSION_STRATEGY=token` |
| `AUTH_TRUSTED_ORIGINS` | Comma-separated origins | Additional trusted origins allowed by `verifyTrustedOrigin` |
| `AUTH_TRUST_PROXY` | `true` \| `false` | Opt-in trust for `X-Forwarded-Host` / `X-Forwarded-Proto` behind a reverse proxy |
| `SKIP_ENV_VALIDATION` | `true` \| `false` | Escape hatch strictly for isolated CI/Docker asset-build steps |

Generate `AUTH_SECRET` with `openssl rand -base64 32`. Never prefix any secret with `NEXT_PUBLIC_`.

---

## 12. Future Module Extraction Compatibility (`P16`)

`P8` structures files cleanly so `P16` can extract `modules/auth` and `modules/rbac` without architectural churn:

- **`auth` without `rbac`:** Session resolution (`session.ts`, `cookies.ts`, `session-codec.ts`, `csrf.ts`, `refresh.ts`, `api.ts`), `AuthProvider`, `useAuth`/`useSession`, and `<AuthGuard>`/`<GuestGuard>` work when `roles` and `permissions` are empty arrays (`[]`).
- **`rbac` layered on `auth`:** Pure predicates (`permissions.ts`), server guards (`authorization.ts`), navigation filtering (`navigation.ts`), `useRole`/`usePermission`, and `<RoleGuard>`/`<PermissionGuard>` consume only the `AuthSubject` (`{ roles, permissions }`) subset of `AuthUser`.
- **`api`, `query`, `zustand`, and `layouts` remain auth-free:** `src/lib/api/*`, `src/components/layouts/*`, and `src/stores/*` never import from `@/lib/auth/*` (enforced by ESLint and `quality-fixtures/auth-state-boundaries.test.mjs`).

---

## 13. What Your Backend Still Owns

Next Foundation secures the Next.js boundary, **not** your upstream identity server. Your backend remains responsible for:

- Password hashing (`Argon2id` / `bcrypt`), credential storage, MFA/WebAuthn/passkeys, email verification, and password-reset flows.
- Brute-force protection, IP/account rate limiting, anomaly detection, and audit logging.
- Authoritative token issuance, server-side session revocation lists, and short grace windows for multi-instance refresh rotation.
- Row-level, tenant-level, and object-ownership authorization on every API endpoint.

---

## 14. Verification & Playground Showcase

- **Automated tests:** `pnpm test:auth` runs 44 behavioral and security tests in `quality-fixtures/auth-*.test.mjs` (cookie attributes, `__Host-`, AES-256-GCM tamper/wrong-key/AAD cookie-swap/4 KB oversize handling, login enumeration resistance, `GET` logout rejection, CSRF/Origin/Sec-Fetch-Site checks, single-flight refresh deduplication & rotation, unsafe mutation non-replay, RBAC deny-by-default, redirect sanitization, Query cache isolation including late stale async writes and the cache guard's attach sweep and effect lifecycle, and ESLint/source boundary checks).
- **Playground showcase:** `/showcase/auth` (plus `/showcase/auth/login`, `/showcase/auth/protected`, and `/showcase/auth/admin`) lives exclusively in `playground-overlay/` and is verified absent from standalone apps by `pnpm validate:standalone`.
