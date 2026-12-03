# ADR-0022: Rendering, Caching, and Performance Budgets

## Status

Accepted (Verified in P12)

## Context

P12 adds performance and caching conventions to `templates/base` on top of the HTTP client (P6), TanStack Query (P7), auth cache isolation (P8), the data table (P9), localized static routes (P10), and the static CSP (P11). Findings while implementing it (Next.js 16.4.6, React 19.3.1, Turbopack builds):

1. **The template already renders statically.** `/[locale]`, the not-found pages, the Open Graph image, `robots.txt`, `sitemap.xml`, and the icon are prerendered; nothing personal is rendered on public routes. There was no accidental dynamic rendering to remove.
2. **Cache Components are not a drop-in change.** Enabling `cacheComponents: true` fails the build ("uncached or runtime data accessed outside `<Suspense>`" for `/[locale]/[...rest]`), and nonce CSP mode reads `headers()` in the root layout, which Cache Components treat as runtime data for every page. Adopting them means restructuring the root layout and all route segment configs.
3. **The Data Cache is shared and keyed by the request.** Next.js keys `fetch` cache entries by URL, method, headers, and body; tags only select entries for revalidation. A tenant or locale that is not part of the request shares one entry. The P6 client already refuses to cache requests with `Authorization`, `Cookie`, or `Proxy-Authorization` headers.
4. **Next.js 16 changed tag revalidation.** `revalidateTag(tag, profile)` requires a profile: `"max"` gives stale-while-revalidate, `{ expire: 0 }` expires immediately. `updateTag(tag)` gives read-your-own-writes and works only in Server Actions.
5. **The browser QueryClient leaked across locales.** The language switcher navigates on the client, so the module-level browser `QueryClient` survived a locale change; a query whose key lacked the locale showed data fetched for the previous one.
6. **The calendar was in the initial JavaScript of every page with a date field or date filter.** `react-day-picker` and its `date-fns` usage (about 14 KiB gzip) loaded before hydration although the calendar only appears in a popover.
7. **The remaining shared JavaScript is justified.** Most of the about 152 KiB gzip shared by every page is the Next.js/React runtime. Root-level `QueryProvider` (query-core about 11 KiB), `TooltipProvider`, and `Toaster` (sonner about 9 KiB) are used across the app; splitting them per route belongs to modularization (P16). `lucide-react` tree-shakes (about 6.5 KiB for the icons used).
8. **`@next/bundle-analyzer` does not support Turbopack.** Next.js 16.4 ships `next analyze`, which reads the Turbopack build. `next build` also writes `.next/diagnostics/route-bundle-stats.json` with the chunks each page loads before hydration (the same `<script>` tags as the HTML).
9. **Simulated Lighthouse throttling overstates LCP on localhost.** With the default `simulate` method the home page reports an LCP of about 3.1 s while the observed LCP equals FCP (under 100 ms): the simulation counts async chunks that finish before first paint as render-blocking. Applied (`devtools`) throttling measures about 2.0 s for the same page.
10. **`next/font/google` downloads fonts during the build.** Builds then need network access, which breaks offline and locked-down CI builds. The template uses the system font stack and no images.
11. **Client-side table models are fast enough up to about 10,000 rows.** TanStack Table core builds the row model for 10,000 rows in about 40 ms and sorts or filters in about 20 ms (Node.js, Apple silicon); at 50,000 rows sorting and filtering take 75–190 ms, which risks the 200 ms INP target on mid-range devices. Pagination keeps the DOM at the page size.

## Decision

1. **Rendering strategy by data, not by habit.** Static by default; time-based ISR (`export const revalidate`) for public data that may be slightly old; on-demand revalidation for public data that changes on known events; dynamic rendering only for request data (session, cookies, search params); `<Suspense>` boundaries with same-size fallbacks per independent slow source. No route changed strategy in P12.
2. **Cache Components are not adopted.** Fetch-level caching stays the mechanism. Lifetimes are named and sized like the built-in `cacheLife` profiles so a later migration maps 1:1. No experimental or app-wide caching flag is enabled (structure test).
3. **Two explicit server cache policies** in `src/lib/cache/policies.ts`, environment-neutral and spread into P6 request options:
   - `cachePolicy.public({ revalidate, tags })` sets `cache: "force-cache"` and `next: { revalidate, tags }`. It replaces any client default.
   - `cachePolicy.noStore()` sets `cache: "no-store"` and `next: { revalidate: 0 }`.
   Separation comes from the request: tenant and locale go into the URL or a header, never only into tags. Credentialed requests stay uncacheable through the existing P6 guard.
4. **Validated hierarchical tags** in `src/lib/cache/tags.ts`: lowercase segments joined by `:`, each segment validated on its own so a value containing `:` cannot produce another scope's tag. `defineCacheTags(resource)` gives `all()`, `detail(id, scope)`, and `scoped({ tenant, locale })`.
5. **Server-only revalidation helpers.** `revalidateCacheTags(tags, { immediate })` (`"max"` or `{ expire: 0 }`), `expireCacheTagsForAction(tags)` (`updateTag`), `revalidateRoutePath(path, type)` (absolute path without query or hash, route patterns need a type), and `revalidateLocalizedPath(path)` in `src/i18n/cache.server.ts` (every locale). All validate before calling Next.js.
6. **Locale-partitioned browser QueryClient.** `getQueryClient(partition)` keeps one client per partition and replaces it when the partition changes; the root layout passes the locale (`<QueryProvider cachePartition={locale}>`). Server behavior (a new client per request), defaults (60 s `staleTime`, single retry owner), and the P8 auth cache guard are unchanged.
7. **Interaction-gated code splitting for heavy widgets.** `LazyCalendar` (`src/components/ui/calendar-lazy.tsx`) loads the calendar with `React.lazy`, shows a calendar-sized skeleton, and is preloaded on pointer enter or focus of the trigger. The shared date picker, date range picker, and data table date filter use it.
8. **Measurable budgets from build output.** `scripts/check-performance-budgets.mjs` (no dependencies) gzips the chunks each page loads before hydration (excluding `nomodule` polyfills), the shared chunks, and all CSS, compares them with `performance-budgets.json`, fails when a route in `staticRoutes` is no longer prerendered, and fails on budgets for routes that no longer exist. `npm run check` runs it after the build; the monorepo runs it for the playground in `pnpm check` and CI.
9. **Bundle analysis with `next analyze`** (`npm run analyze`) instead of `@next/bundle-analyzer`.
10. **Lab vitals are a manual, reproducible check.** `scripts/measure-lab-vitals.mjs` (monorepo only) runs a pinned Lighthouse through `pnpm dlx` against `next start`, applied throttling by default, median of N runs. Targets: LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms as the lab proxy for INP. Field monitoring (real-user metrics) is P14.
11. **Fonts and images.** `next/font/google` is a lint error; brand fonts use `next/font/local`. Images use `next/image` with dimensions (or `fill` with `sizes`) and `preload` only for the LCP image.
12. **Tables.** Client mode for up to about 10,000 rows, server mode beyond that; no virtualization in the template.

## Alternatives Considered

- **Adopt Cache Components and `"use cache"` now.** Rejected: requires restructuring the root layout and route configs, conflicts with nonce CSP mode, and changes rendering of every route — out of proportion for P12 and not validated.
- **A caching wrapper around `fetch` or the HTTP client.** Rejected: duplicates Next.js primitives (`next.revalidate`, `tags`); policies are plain option objects instead.
- **Tags as the isolation mechanism (`products:tenant:acme`).** Rejected: tags do not change the cache key, so they cannot prevent sharing.
- **Locale in every query key instead of partitioning.** Rejected as the only defense: one forgotten key leaks. Keys should still include the locale when the response depends on it.
- **`@next/bundle-analyzer`.** Rejected: webpack only.
- **Size Limit or bundlewatch.** Rejected: new dependencies that measure files rather than per-route initial JavaScript.
- **Lighthouse CI as a dependency and CI gate.** Rejected for P12: adds a heavy dependency and Chrome to CI, and lab scores on shared runners are noisy. Budgets are the deterministic gate.
- **Precompiled next-intl messages (`experimental.messages.precompile`).** Rejected: experimental and tied to the message extraction workflow.
- **Virtualizing the data table.** Rejected: pagination already bounds the DOM; virtualization adds a dependency and accessibility work without a measured need.

## Consequences

- Server data functions state their caching intent; personalized data cannot be cached by accident without also bypassing the P6 credential guard.
- On-demand revalidation is validated and locale-aware.
- A language switch starts from an empty browser query cache (one refetch of visible queries).
- Pages with date fields load about 14 KiB gzip less JavaScript before hydration (playground `/showcase/data-management`: 409.5 → 395.1 KiB); the calendar arrives on first open, usually preloaded on hover or focus.
- Budget regressions and accidental dynamic rendering fail `check` locally and in CI.
- Browser builds stay offline-reproducible (no font downloads).

## Trade-offs

- Root providers keep `@tanstack/query-core`, the tooltip provider, and sonner in every page's JavaScript until modules (P16) make them optional.
- Budgets measure bytes, not user experience; lab vitals are manual and machine-dependent, and only field data (P14) shows real values.
- Budgets need a deliberate update when a route legitimately grows.
- Without Cache Components, caching is per `fetch`; computations that are not `fetch` calls are not cached across requests.
