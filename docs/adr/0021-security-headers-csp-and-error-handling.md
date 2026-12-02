# ADR-0021: Security Headers, Content Security Policy, and Error Handling

## Status

Accepted (Verified in P11)

## Context

P11 hardens `templates/base` on top of the networking errors (P6), the auth Proxy, CSRF, and redirect checks (P8), the form error mapping (P9), and the localized routes, JSON-LD, and Proxy (P10). Findings while implementing it:

1. **Nonces and static rendering exclude each other.** Next.js 16 adds a nonce to its scripts only when it can read one from the request's `Content-Security-Policy` header at render time. Prerendered HTML is produced once at build time, so it cannot carry a per-request nonce, and reading the nonce (`headers()`) makes a page dynamic. All public pages of the template are statically rendered (P10).
2. **Next.js and `next-themes` need inline scripts.** Static pages inline the RSC payload (`self.__next_f.push(...)`), and `next-themes` injects an inline script before hydration to avoid a theme flash. Neither works under a hash-only policy, because the payload changes with every build and page.
3. **Inline styles are unavoidable.** Radix primitives set `style` attributes (popper positioning, CSS variables), Sonner and `next-themes` set styles at runtime, and React renders `style` props as attributes. Blocking `'unsafe-inline'` styles breaks overlays and theming.
4. **`next.config.ts` cannot import `server-only` modules**, so the header configuration cannot live in `env.server.ts`.
5. **The next-intl middleware copies `request.headers` into its rewrite and next responses** (`x-middleware-request-*`). The Proxy must set the nonce headers on the incoming request before routing, otherwise rendering does not see them; a client-supplied `x-nonce` is overwritten in the same step.
6. **API routes and files are outside the Proxy matcher** (P10). Headers from the Proxy never reach them; `next.config.ts` `headers()` does.
7. **HSTS pins hosts.** A production build served over HTTPS on `localhost` would pin it for a year, and `upgrade-insecure-requests` breaks plain-HTTP production servers used locally and in CI.
8. **Zod 4 probes for `eval` support** (`try { Function("") } catch {}`) the first time a schema is parsed in the browser. The CSP blocks it as intended and Zod falls back to its non-JIT parser, but the browser reports a `script-src` violation. The only switch, `z.config({ jitless: true })`, is global configuration, which P10 forbids ([ADR-0020](./0020-internationalization-and-seo-architecture.md), finding 8).
9. **Next.js error boundaries only receive a digest for server errors in production**, but in development and for client errors `error.message` is the original message. Showing `error.message` in an `error.tsx` boundary leaks internals whenever an error is thrown on the client.
10. **`global-error.tsx` replaces the root layout.** No next-intl provider, request configuration, theme provider, or loaded catalog exists there, and it must render its own `<html>` and `<body>`.
11. **The P6–P10 protections already cover most of the audit.** CSRF (`Sec-Fetch-Site`, `Origin`, session-bound double-submit token) on cookie-authenticated mutating Route Handlers, localized `returnTo` validation, JSON-LD escaping, prototype-key rejection in field-error paths and message picking, server-only secrets, and `rel="noopener noreferrer"` on external links. The audit found one verified vulnerability: the critical `cross-spawn` advisory GHSA-ghv9-86vm-4v8m in a transitive development dependency.

## Decision

1. **One configuration module.** `src/config/security.ts` (not `server-only`, nothing secret) validates `CSP_MODE`, `CSP_REPORT_ONLY`, and `CSP_REPORT_URI` with Zod and holds `additionalSources` (exact origins per fetch directive) and the HSTS settings. The origin of an absolute `NEXT_PUBLIC_API_BASE_URL` is added to `connect-src` automatically. `src/lib/security/csp.ts` is the only module that writes CSP keywords and nonces (structure test); `src/lib/security/headers.ts` builds the header sets.
2. **Static policy by default (`CSP_MODE=static`).** `next.config.ts` `headers()` sends one policy on every response, including API routes, files, redirects, and not-found pages:
   - `default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src`, `connect-src`, `media-src`, `frame-src 'self'` plus configured origins;
   - `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`;
   - `'unsafe-eval'` only in development (React's debugging features). Wildcards, schemes, and keywords in `additionalSources` are rejected at startup.
   Static rendering stays intact: the same 20 prerendered HTML files as before P11.
3. **Opt-in nonce policy (`CSP_MODE=nonce`).** The Proxy creates a nonce per request (16 random bytes, `crypto.getRandomValues`), puts the policy and `x-nonce` on the request before routing, and sends the policy on the response, including redirects. `script-src 'self' 'nonce-…' 'strict-dynamic'` without `'unsafe-inline'`. The locale layout reads the nonce for `next-themes` only in this mode (`getCspNonce`, `server-only`). Every page becomes dynamic; this is documented, not hidden.
4. **Report-only rollout.** `CSP_REPORT_ONLY=true` sends `Content-Security-Policy-Report-Only`. `CSP_REPORT_URI` (root-relative or `https`, no credentials or separators) adds `report-uri`, `report-to`, and `Reporting-Endpoints`. The template ships no report collector.
5. **Other headers** (every response, both modes): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that disables unused powerful features, `X-Frame-Options: DENY` (legacy fallback for `frame-ancestors`), `Cross-Origin-Opener-Policy: same-origin`, and `poweredByHeader: false`. `Strict-Transport-Security: max-age=31536000` and `upgrade-insecure-requests` only for a production build whose `NEXT_PUBLIC_APP_URL` is `https`; `includeSubDomains` and `preload` stay off until the deployment owner opts in.
6. **Safe error contract** (`src/lib/errors/`):
   - `toSafeError` normalizes anything to a JSON-serializable `SafeError` (kind, status, generic English message, code, request id, digest, retryability, retry delay, field errors). Details come only from `ApiError` and the branded `AuthenticationError`; anything else becomes `unexpected` (or `server` with a digest).
   - `redact` and `redactText` remove credentials from values before logging: sensitive keys, bearer/basic tokens, JWTs, URL user info, and sensitive query parameters. They skip prototype keys, bound depth and size, and mark cycles.
   - `errorResponse` (`server-only`) returns RFC 9457 Problem Details that the P6 client parses back into `ApiError`, with `no-store`, the request id, and `Retry-After`; it logs 5xx failures. `runAction` returns an `ActionResult` from Server Actions. Both rethrow Next.js control-flow signals (`redirect()`, `notFound()`, `forbidden()`, `unauthorized()`) with `unstable_rethrow`.
7. **Error boundaries.**
   - `RouteError` (shared, locale-agnostic, English defaults) picks the message from the error's kind, offers retry only for retryable kinds, and shows the request id or digest as the reference. Callers pass `useRouteErrorLabels()` from `src/i18n/labels.ts`, following the P10 pattern. No boundary reads `error.message`, `error.stack`, or `error.cause` (structure test).
   - `[locale]/error.tsx` renders it with a localized link home; segments can add their own boundary with `as="h2"`.
   - `global-error.tsx` uses no providers: it bundles the few strings it needs per locale (`src/i18n/global-error-messages.ts`), takes the locale from the URL, and renders `<html lang dir>`, a localized `<title>`, and the global stylesheet. The P10 rule against `@/i18n` imports there is narrowed to its purpose: only `config` and `global-error-messages`, neither of which reaches next-intl (structure test).
8. **Prohibited patterns (ESLint, `src/**`).** `eval`, `new Function`, `javascript:` URLs, `target="_blank"` without `noreferrer`, `dangerouslySetInnerHTML` (one scoped exception: the P10 JSON-LD component), `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`, and `NEXT_PUBLIC_*` variables named like secrets. Seven fixtures, one of them clean.
9. **CI security tooling.**
   - Required job "Security scans": `pnpm audit --audit-level=high` (fails on high and critical advisories in any workspace dependency) and `gitleaks` 8.30.1 (release archive verified against a pinned SHA-256) over the full Git history with redacted findings.
   - `.gitleaks.toml` extends the default rules with one allowlist that needs both a listed path and a listed pattern: the synthetic secrets of the auth tests and the standalone validation. Test values that look like real provider keys are replaced instead of allowlisted.
   - `pnpm test:security` (59 Node-runner tests) runs in "Quality gates" and against the standalone copy.
10. **Dependency fix.** `cross-spawn` 7.0.6 → 7.1.2 in the lockfile only (no manifest change).

## Alternatives Considered

- **Nonce policy by default.** It is the stricter policy, but every page becomes dynamic, which removes CDN caching of HTML and contradicts P10's static rendering contract. Rejected as the default, kept as a tested opt-in.
- **Hash-based `script-src` for static pages.** The inline RSC payload differs per page and build. Hashes would have to be computed after the build and served per page. Rejected; Next.js has no supported mechanism for it.
- **Policy in the Proxy for every response.** The Proxy does not run for API routes and files, and running it for them would make P10's matcher broader. `next.config.ts` covers everything in static mode.
- **A security-header library (for example `next-safe`, `helmet`) or a sanitizer.** Unnecessary for a fixed header set; the template renders no untrusted HTML. Rejected (dependency test).
- **Sentry or another error monitor now.** Monitoring belongs to P14. Server errors go to `console.error` with redaction; P14 replaces the sink.
- **`z.config({ jitless: true })` in a client module.** Would silence finding 8, but adds global configuration, which P10 forbids. Rejected; documented as expected report noise.

## Consequences

- Generated applications get a working CSP with no configuration. Adding a third-party script, image host, or API origin means adding its exact origin to `additionalSources`; wildcards fail at startup.
- The static policy allows inline scripts. Its value comes from blocking `eval`, plugins, base-tag injection, framing, form hijacking, and foreign script, style, connect, and frame origins, together with React's escaping and the lint rules. Applications that render user-controlled HTML or need protection against script injection should switch to `CSP_MODE=nonce`.
- Headers are resolved when the application is built. Changing `CSP_*` or `NEXT_PUBLIC_APP_URL` needs a rebuild, and `CSP_MODE` must have the same value for `next build` and `next start`.
- In nonce mode, API routes and files keep the other headers but have no policy, because the Proxy does not run for them. JSON and static files do not execute scripts.
- Browsers report Zod's `eval` probe as a `script-src` violation once per page load on pages that parse with Zod in the browser. Report collectors should ignore `script-src` reports with `blocked-uri` `eval` from the application's own chunks.
- The new "Security scans" job must be added to the branch protection's required status checks.
- Rate limiting is represented in the error contract (`rate-limited`, `Retry-After`) but not enforced: it needs shared storage and belongs to the deployment (P15) or the backend.

## Trade-offs

- **Static rendering vs. script injection resistance.** The default favors static rendering, CDN caching, and zero configuration; the nonce mode favors resistance to script injection at the cost of dynamic rendering.
- **One policy for all routes vs. per-route policies.** Simpler and harder to misconfigure, but routes that embed third-party content widen the policy for every route.
- **`'unsafe-inline'` styles.** Accepted for Radix, Sonner, and `next-themes`. CSS injection is a much weaker attack than script injection.
- **Generic messages by kind vs. backend messages.** Users see fewer specific messages, and nothing internal reaches them. Field-level messages from validated backend errors still reach forms (P9).
