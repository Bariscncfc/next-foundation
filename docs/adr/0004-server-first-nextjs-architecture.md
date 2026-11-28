# ADR-0004: Server-First Next.js Architecture

## Status

Accepted (Next.js 16 Compatibility Pending Verification in P2)

## Context

Modern Next.js (App Router) shifts default component execution to the server via React Server Components (RSC), streaming `Suspense`, Server Actions, and explicit caching directives. Treating a Next.js 16 App Router application like a legacy client-side SPA—wrapping root layouts in giant `"use client"` boundaries and fetching initial page data inside `useEffect`—negates SSR/streaming performance, bloats client JavaScript bundles, and weakens server-side data security.

## Decision

Adopt a **server-first Next.js App Router architecture** targeting **Next.js `16.x`**:

- Components are **Server Components by default**.
- `"use client"` directives are placed only on leaf interactive components (forms, stateful controls, browser API consumers).
- Initial route data fetching, authorization checks, and secret-bearing integrations execute on the server, guarded by `import "server-only"` where sensitive modules exist.
- Caching and revalidation behavior must be declared explicitly rather than relying on implicit defaults.
- Exact `next@16.x`, compatible `react` / `react-dom` peer versions, Tailwind CSS v4 integration, and third-party library RSC compatibility will be verified empirically beginning in **Phase P2**.

## Alternatives Considered

1. **Next.js Pages Router:** Mature and stable, but in maintenance posture relative to App Router innovations (RSC, streaming layouts, native Server Actions, granular metadata APIs).
2. **Client-First SPA Mode inside App Router:** Easier migration path for legacy SPA habits, but ships unnecessary client bundles and sacrifices SEO, LCP, and server-only data boundaries.
3. **Alternative React Meta-Frameworks (Remix / React Router v7, TanStack Start):** Strong tools, but outside the core scope of a dedicated Next.js foundation.

## Consequences

- Minimal baseline client-side JavaScript for `minimal` and `public-web` profiles and faster initial data loads for `enterprise` and `saas` profiles.
- Clear physical separation between trusted server environments and untrusted browser bundles.

## Trade-offs

- Requires strict discipline around RSC serialization boundaries, provider placement (`src/providers/`), and compatibility verification for UI/state libraries under React's Server Component model.
