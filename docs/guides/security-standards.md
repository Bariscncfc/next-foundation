# Security & Authentication Standards

Security is treated as a baseline architectural invariant across Next Foundation's base template, optional modules, and CLI packages.

---

## 1. Authentication as an Integration Contract

Next Foundation defines authentication (`modules/auth`) as a **backend-independent integration adapter contract—not a standalone backend identity server** ([ADR-0007](../adr/0007-backend-independent-authentication.md), [ADR-0018](../adr/0018-authentication-session-and-rbac-architecture.md); full implementation guide: [Authentication & Authorization Guide](./authentication.md)).

Real-world Next.js teams integrate with diverse identity systems: custom enterprise OIDC/OAuth2 gateways, BFF session APIs, Auth.js, Better Auth, Clerk, AWS Cognito, Keycloak, or Supabase. Therefore, `modules/auth` establishes a clean boundary (`AuthAdapter`):

- `getSession()` — Server-only resolver returning a validated `Session | null`.
- `requireSession()` — Server-only guard that redirects unauthenticated requests or throws an unauthorized `ApiError`.
- `signIn()` / `signOut()` / callback handlers — Thin adapter entrypoints wired to the chosen identity backend.

Application features (`src/features/*`) consume **only** the normalized `Session` and `AuthUser` contracts—never coupling UI or domain code directly to a specific auth vendor SDK.

---

## 2. Server-Side Authorization & RBAC

1. **Never Rely Solely on Client UI or Edge Middleware for Security:**
   - Hiding a button or link in React (`<Can permission="users:delete">`) is a UX convenience, **never** a security boundary.
   - Next.js `middleware.ts` / `proxy.ts` may perform optimistic cookie-presence redirects for UX speed, **never** serve as the sole authorization gate.
2. **Enforce Authorization at the Data Access Layer (DAL) & Mutation Boundary:**
   - Every Server Component data query, Server Action, and Route Handler must verify the caller's authenticated session and permissions on the server immediately before accessing data or invoking upstream mutations.
3. **Role-Based & Permission-Based Checks (`modules/rbac`):**
   - Model access via explicit permission capabilities (`users:read`, `users:write`, `billing:manage`) mapped from roles (`admin`, `member`, `viewer`), rather than scattering `user.role === "admin"` checks across components.
   - Default to **deny-by-default**: unknown or missing permissions always evaluate to `false`.

---

## 3. Session & Token Security

1. **No Authentication Tokens in `localStorage` or `sessionStorage` by Default:**
   - Storing bearer/refresh tokens in Web Storage exposes credentials to complete exfiltration under any XSS gadget.
2. **Cookie Security Baseline:**
   - Session cookies must use:
     - `HttpOnly` (inaccessible to `document.cookie`)
     - `Secure` (HTTPS-only in production; `localhost` exception in local dev only)
     - `SameSite=Lax` (or `SameSite=Strict` for high-security internal consoles)
     - Explicit `Path=/` and bounded `Max-Age` / `Expires`.
3. **CSRF Protection:**
   - Align CSRF defenses with the active authentication model:
     - Next.js Server Actions verify `Origin` vs `Host` headers natively; ensure custom `NextConfig` `allowedOrigins` are tightly scoped if reverse proxies are used.
     - Custom cookie-authenticated Route Handlers (`POST`/`PUT`/`PATCH`/`DELETE`) must enforce `SameSite` cookies **plus** `Origin`/`Referer` verification or anti-CSRF token headers when cross-origin flows exist.
     - In the template, `authorizeRouteHandler` runs `verifyCsrfRequest` (`Sec-Fetch-Site`, `Origin`, and a session-bound double-submit token) for every unsafe method (P8; regression-tested in P11).
4. **Redirect targets:** `returnTo` destinations go through `sanitizeRedirectPath` (`src/lib/auth/redirects.ts`): same-origin paths only, with protocol-relative, backslash, and encoded variants rejected. Never redirect to a URL taken from a query parameter, header, or form field without it.

---

## 4. XSS, CSP & HTTP Security Headers

1. **XSS Prevention:**
   - Rely on React's automatic JSX escaping.
   - Avoid `dangerouslySetInnerHTML`. When rendering untrusted rich HTML or Markdown is unavoidable, sanitize strictly with an audited allowlist sanitizer before rendering, and prefer structured JSON-LD serialization (escaping `<` as `\u003c`) for SEO scripts.
   - Validate user-supplied URLs (`href`, `src`, redirects) against explicit `https:` / `http:` / relative-path allowlists to block `javascript:` URI injection and open-redirect attacks.
   - ESLint rejects `eval`, `new Function`, `javascript:` URLs, `target="_blank"` without `noreferrer`, `dangerouslySetInnerHTML` (except `src/components/shared/json-ld.tsx`), `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`, and `NEXT_PUBLIC_*` variables named like secrets (P11).
2. **HTTP Security Headers (P11, [ADR-0021](../adr/0021-security-headers-csp-and-error-handling.md)):**
   - Configuration: `src/config/security.ts`. Builders: `src/lib/security/` (`csp.ts` is the only module that writes CSP keywords and nonces). `next.config.ts` sends the headers on every response, including API routes, files, redirects, and not-found pages:
     - `Content-Security-Policy` (below);
     - `X-Content-Type-Options: nosniff`;
     - `Referrer-Policy: strict-origin-when-cross-origin`;
     - `Permissions-Policy` disabling accelerometer, browsing topics, camera, geolocation, gyroscope, magnetometer, microphone, payment, and USB;
     - `X-Frame-Options: DENY` (legacy fallback for `frame-ancestors 'none'`);
     - `Cross-Origin-Opener-Policy: same-origin`;
     - no `X-Powered-By`;
     - `Strict-Transport-Security: max-age=31536000` and `upgrade-insecure-requests` only for a production build whose `NEXT_PUBLIC_APP_URL` is `https` (enable `includeSubDomains` / `preload` in the configuration once every subdomain is HTTPS-only).
   - Headers are resolved at build time: rebuild after changing `CSP_*` or `NEXT_PUBLIC_APP_URL`, and use the same `CSP_MODE` for `next build` and `next start`.
3. **Content Security Policy strategies:**

   | | `CSP_MODE=static` (default) | `CSP_MODE=nonce` |
   | :--- | :--- | :--- |
   | `script-src` | `'self' 'unsafe-inline'` | `'self' 'nonce-…' 'strict-dynamic'` |
   | Rendering | Static pages stay static | Every page renders dynamically |
   | Sent by | `next.config.ts`, every response | The Proxy, per request (pages and redirects) |

   - Both modes: `default-src 'self'`, `style-src 'self' 'unsafe-inline'` (Radix, Sonner, `next-themes`), `img-src 'self' data: blob:`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`. `'unsafe-eval'` only in development. No wildcards.
   - The static policy allows inline scripts because prerendered HTML cannot carry a per-request nonce. It still blocks `eval`, plugins, base-tag injection, framing, form hijacking, and foreign origins. Choose `nonce` when the application renders user-controlled HTML or must resist script injection more than it needs static pages.
   - Third-party origins: add exact origins to `additionalSources` in `src/config/security.ts` (for example `"img-src": ["https://images.example.com"]`). Wildcards, schemes, and keywords fail at startup. The origin of an absolute `NEXT_PUBLIC_API_BASE_URL` is added to `connect-src` automatically.
   - Rollout: `CSP_REPORT_ONLY=true` sends `Content-Security-Policy-Report-Only`; `CSP_REPORT_URI` (root-relative or `https`) adds `report-uri`, `report-to`, and `Reporting-Endpoints`. Watch the reports, then enforce.
   - Known report noise: Zod 4 probes `Function("")` once when it first parses in the browser. The policy blocks it, Zod falls back to its non-JIT parser, and the browser reports a `script-src` violation with `blocked-uri` `eval` from the application's own chunk. Ignore it in the report collector; `z.config({ jitless: true })` is not used because global Zod configuration is forbidden (P10).

---

## 5. Environment Variables & Secret Protection

1. **Validation at Build and Render (`src/config/env.server.ts`, `src/config/env.client.ts`):**
   - Validate all server and client environment variables with Zod when their module is first evaluated (during `next build` for prerendered routes, at request time for dynamic routes). Validation errors name the variable and the reason, never the received value.
   - An explicit `SKIP_ENV_VALIDATION=true` escape hatch, strictly for Docker asset-build layers or isolated CI lint runs, is introduced together with the first required variable (P8/P15); the P2 base template requires none.
2. **Strict Server vs Client Split:**
   - Only public, non-sensitive configuration (`NEXT_PUBLIC_APP_URL`, public analytics IDs) may use the `NEXT_PUBLIC_` prefix, and only in `env.client.ts`, referenced as literal `process.env.NEXT_PUBLIC_*` expressions.
   - Server secrets (`AUTH_SECRET`, `INTERNAL_API_KEY`, webhook signing secrets) live in `env.server.ts`, guarded by `import "server-only"` so importing them from client code fails the Next.js build immediately (verified in P2).
3. **Networking Layer Safety (P6):**
   - API clients never expose raw response bodies, headers, credentials, or stack traces through `ApiError`; endpoints are paths inside the configured base URL (absolute and protocol-relative URLs are rejected, which is a path guard, not SSRF protection); responses to requests that carry `Authorization`/`Cookie` headers are not cached unless explicitly allowed. `API_BASE_URL` is server-only; `NEXT_PUBLIC_API_BASE_URL` is public and must not contain credentials. Details: [API & Networking Guide](./api-networking.md).
4. **Zero Hardcoded Credentials:**
   - Never commit real secrets, API tokens, private keys, or customer data in templates, fixtures, tests, or `.env.example`.
   - `.gitignore` blocks `.env` and `.env.*` while tracking `.env.example` with safe placeholder values.

---

## 6. Supply Chain & CLI Security

1. **Minimal & Audited Dependencies:**
   - Every dependency introduced into `templates/base` or `modules/*` requires a documented architectural purpose.
   - Dependency and secret scanning run in the required CI job "Security scans" (below).
2. **Dependency and secret scanning (P11):**
   - `pnpm audit --audit-level=high` (`pnpm audit:deps` locally) fails on high and critical advisories in any workspace dependency, including tooling, which runs in CI and on developer machines. Moderate and low advisories do not fail the build; fix them in regular updates.
   - Fix advisories by updating the dependency. For transitive packages, prefer a lockfile-only update (`pnpm update -r --depth Infinity <package>`) over overrides. When no fixed version exists, add an `auditConfig.ignoreGhsas` entry in `pnpm-workspace.yaml` for that single advisory, with a comment naming the advisory, why the vulnerable code path is unreachable, and a review date; never lower `--audit-level`.
   - `gitleaks` scans the full Git history with the default rules (release archive pinned by version and SHA-256 in `.github/workflows/ci.yml`; update both together). Findings are redacted in the log.
   - Exceptions live in `.gitleaks.toml`: one allowlist that matches only when both the file path and the value pattern match. Add a test secret there only when it must have a realistic format (for example the auth cookie tests); otherwise use a value that does not look like a real provider key. A real secret that reached the history must be rotated: removing it from the code does not remove it from Git.
3. **CLI Filesystem & Execution Hardening:**
   - Enforce canonical path sandboxing to prevent directory traversal (`../`) when processing module manifests or generator inputs.
   - Execute child processes (`pnpm`, `npm`, `git`) with argument arrays—never interpolating user input into `shell: true` command strings.
   - Publish npm packages from automated CI workflows with npm provenance attestations enabled (P25).

---

## 7. Error Handling (P11)

1. **What may leave the server.** Only `SafeError` fields (`src/lib/errors/normalize.ts`): kind, status, a generic message, a safe code, the request id or digest, retryability, and validated field errors. `toSafeError` takes details only from `ApiError` (P6) and `AuthenticationError` (P8); any other error becomes `unexpected`. Never return or render `error.message`, stacks, causes, or upstream bodies.
2. **Route Handlers** catch failures with `return errorResponse(error, { requestId: requestIdFrom(request), operation: "projects.create" })` (`src/lib/errors/server.ts`): RFC 9457 Problem Details with `no-store`, `x-request-id`, and `Retry-After`, which the P6 client parses back into `ApiError`. 5xx failures are logged with credentials redacted.
3. **Server Actions** wrap their body in `runAction(() => …)` and return an `ActionResult` (`{ ok: true, data }` or `{ ok: false, error: SafeError }`) so forms can show field errors and offer a retry.
4. **Control flow survives.** `errorResponse` and `runAction` rethrow `redirect()`, `notFound()`, `forbidden()`, and `unauthorized()` (`unstable_rethrow`). Custom `try`/`catch` blocks around code that may call them must do the same.
5. **Boundaries.**
   - `src/app/[locale]/error.tsx` renders `RouteError` with `useRouteErrorLabels()`: a localized message by error kind, retry only when retrying may succeed, the request id or digest as the support reference, and a link home.
   - Nested segments that should keep their layout on screen add their own `error.tsx` with `<RouteError as="h2" … />`.
   - `src/app/global-error.tsx` handles failures of the locale layout itself. It has no providers: its strings are bundled per locale in `src/i18n/global-error-messages.ts`, and the locale comes from the URL.
   - Not-found pages: `src/app/[locale]/not-found.tsx` (localized) and `src/app/not-found.tsx` (outside any locale), both `noindex` (P10).
6. **Logging.** `logServerError` delegates to `reportServerError` (P14): structured JSON via `serverLogger`, credentials redacted with `redact` (`src/lib/errors/redaction.ts`), optional Sentry through a dynamic adapter, and dedupe with `instrumentation.onRequestError`. See the [Observability Guide](./observability.md).
