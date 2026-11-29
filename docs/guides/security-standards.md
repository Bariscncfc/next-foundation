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

---

## 4. XSS, CSP & HTTP Security Headers

1. **XSS Prevention:**
   - Rely on React's automatic JSX escaping.
   - Avoid `dangerouslySetInnerHTML`. When rendering untrusted rich HTML or Markdown is unavoidable, sanitize strictly with an audited allowlist sanitizer before rendering, and prefer structured JSON-LD serialization (escaping `<` as `\u003c`) for SEO scripts.
   - Validate user-supplied URLs (`href`, `src`, redirects) against explicit `https:` / `http:` / relative-path allowlists to block `javascript:` URI injection and open-redirect attacks.
2. **HTTP Security Headers (`templates/base` + P11):**
   - Configure baseline defensive headers in `next.config.ts` / middleware:
     - `Content-Security-Policy` (nonce-based or strict host-based policy documented per deployment profile)
     - `X-Content-Type-Options: nosniff`
     - `Referrer-Policy: strict-origin-when-cross-origin`
     - `Permissions-Policy` (disabling unused camera, microphone, geolocation, payment APIs by default)
     - `Strict-Transport-Security` (`HSTS` on HTTPS production deployments)
     - Frame-ancestors restriction via CSP (`frame-ancestors 'none'` or `'self'`).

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
   - Run automated dependency vulnerability checks (`pnpm audit` / GitHub Dependabot or Renovate) in CI.
2. **CLI Filesystem & Execution Hardening:**
   - Enforce canonical path sandboxing to prevent directory traversal (`../`) when processing module manifests or generator inputs.
   - Execute child processes (`pnpm`, `npm`, `git`) with argument arrays—never interpolating user input into `shell: true` command strings.
   - Publish npm packages from automated CI workflows with npm provenance attestations enabled (P25).
