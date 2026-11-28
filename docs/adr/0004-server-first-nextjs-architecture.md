# ADR-0004: Server-First Next.js Architecture

## Status

Accepted (Next.js 16 Compatibility Verified in P2)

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

## P2 Compatibility Verification

Verified on Node.js `24.15.0` with pnpm `12.23.0`, against npm registry metadata and empirical installs/builds of `templates/base` inside the workspace and as a standalone app outside it:

| Package | Version | Finding |
| :--- | :--- | :--- |
| `next` | `16.4.6` | Latest stable (`latest` dist-tag); `engines.node >=20.9.0`; peers `react`/`react-dom` `^18.2.0 \|\| ^19.0.0`. Turbopack is the default for `dev` and `build`. |
| `react`, `react-dom` | `19.3.1` | Latest stable; satisfies the Next.js peer range. |
| `typescript` | ~~`^7.0.2`~~ → `6.0.3` (P3) | **Superseded in P3 by [ADR-0013](./0013-code-quality-toolchain-and-typescript-6-pin.md):** pinned to `6.0.3` because typescript-eslint does not support TypeScript 7. The P2 record follows. Latest stable at P2. `next build` type-checks through the TypeScript 7 native CLI and fails on type errors (verified with an intentional error). The monorepo tooling pin `~6.0.3` ([ADR-0011](./0011-workspace-toolchain-baseline.md)) does not apply to generated apps. TypeScript 7 does not load language-service plugins, so the `next` plugin entry in `tsconfig.json` is inert in editors. |
| `tailwindcss`, `@tailwindcss/postcss` | `^4.3.5` | CSS-first configuration (`@import "tailwindcss"`, `@theme inline`) via `postcss.config.mjs`; utilities verified in production CSS output. |
| `zod` | `^4.6.7` | Environment validation (`z.url({ protocol })`, `safeParse`). |
| `server-only` | `^0.0.1` | Importing a `server-only` module from a Client Component fails `next build` (verified). |

Additional findings:

- pnpm 12's default dependency build-script denial does not block installation: `sharp` and Tailwind's native `oxide` binaries are delivered through optional platform packages without install scripts.
- Next.js 16.4 error boundaries receive `error`, `reset`, and `retry`. `retry` refreshes server data and then resets the boundary, so the template's `error.tsx`/`global-error.tsx` use `retry`.
- `next typegen` generates route types without a full build; the template's `typecheck` script runs `next typegen && tsc --noEmit` so standalone type-checking works on a fresh checkout.
- `next dev` writes a managed `AGENTS.md` block when it detects an AI coding agent (`agentRules`, enabled by default). The template keeps the default and does not ship the file.
- `NODE_ENV` is forced and inlined by Next.js during `next build`, so a non-standard value only produces a warning; it cannot fail the server environment schema in practice.

## P3 Update

The `typescript` row above was superseded in P3: generated apps pin TypeScript `6.0.3` exactly, the `next` language-service plugin is active in editors again, and the TypeScript 7 limitations listed above remain the reason for the future upgrade conditions in [ADR-0013](./0013-code-quality-toolchain-and-typescript-6-pin.md).
