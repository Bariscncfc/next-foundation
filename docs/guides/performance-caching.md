# Performance & Caching

Conventions for rendering strategies, server and client caching, code splitting, assets, budgets, and measurement in `templates/base` (P12). Decisions and rejected alternatives: [ADR-0022](../adr/0022-rendering-caching-and-performance-budgets.md). Networking details: [API & Networking](./api-networking.md); client cache: [State Management](./state-management.md).

## 1. Rendering strategies

Choose by the data a page needs. The default is static.

| Strategy | Use when the data is… | How |
| :--- | :--- | :--- |
| Static (SSG) | the same for every visitor and known at build time | Nothing to do. `generateStaticParams` for dynamic segments. |
| ISR (time) | public and may be minutes or hours old | `export const revalidate = <seconds>` in the page or layout |
| ISR (on demand) | public and changes on known events (CMS publish, admin edit) | Cache policy with tags plus `revalidateCacheTags` / `revalidateLocalizedPath` |
| Dynamic | per request: session, cookies, headers, search params | Reading them makes the route dynamic; `connection()` when nothing else does |
| Streaming | dynamic with independent slow parts | One `<Suspense>` per independent slow source, fallback of the final size |

Rules:

- **Do not change a route's strategy without a reason** (personal data, freshness requirement). `check:performance` fails when a route in `staticRoutes` stops being prerendered.
- **Every localized page starts with `resolveRequestLocale(params)`**, which keeps it static (P10). `CSP_MODE=nonce` makes every page dynamic by design (P11).
- **Suspense boundaries:** one per slow source, not one per component. A fallback with the same footprint as the content prevents layout shift (CLS). `loading.tsx` is a route-level boundary and hides the whole page; prefer granular boundaries for pages with a fast shell.
- **Cache Components (`cacheComponents`, `"use cache"`) are not enabled** (ADR-0022). Do not enable them or other experimental caching flags in a generated app without migrating and validating every route.

## 2. Server data cache

The Next.js Data Cache stores `fetch` responses on the server, shared by **every** user, tenant, and locale. Entries are keyed by URL, method, headers, and body. Tags never separate entries; they only select entries for revalidation.

Every server read picks one policy from `@/lib/cache/policies` and spreads it into the request options:

```ts
import { serverApi } from "@/lib/api/server";
import { cachePolicy } from "@/lib/cache/policies";
import { defineCacheTags } from "@/lib/cache/tags";

export const productTags = defineCacheTags("products");

// Public: identical for everyone who sends this request. Locale is part of the URL.
await serverApi.get("/products", {
  query: { locale },
  schema: productList,
  ...cachePolicy.public({
    revalidate: "hours",
    tags: [productTags.all(), productTags.scoped({ locale })],
  }),
});

// Personal: never stored.
await serverApi.get("/me/orders", { headers: authHeaders, schema, ...cachePolicy.noStore() });
```

| Policy | Request options | Use for |
| :--- | :--- | :--- |
| `cachePolicy.public({ revalidate, tags })` | `cache: "force-cache"`, `next: { revalidate, tags }` | Catalogs, CMS content, reference data |
| `cachePolicy.noStore()` | `cache: "no-store"`, `next: { revalidate: 0 }` | Anything personal, credentialed, or always fresh |

- **`revalidate`:** `"seconds"` (1), `"minutes"` (60), `"hours"` (3,600), `"days"` (86,400), `"weeks"` (604,800), `"max"` (2,592,000), a positive whole number of seconds, or `false` (until revalidated on demand). The names and values match Next.js `cacheLife` profiles (test).
- **Isolation rules:**
  1. Everything the backend varies by (tenant, locale, currency, feature flag) must be in the URL or a request header. Otherwise two audiences share one entry.
  2. Never cache a response that depends on the session. The HTTP client refuses cached requests with `Authorization`, `Cookie`, or `Proxy-Authorization` headers, including headers added by hooks. `allowAuthenticatedCache` is only for responses that are provably identical for every user (for example a service token reading public data).
  3. Pages that read the session are dynamic; their own HTML is not cached (`Cache-Control: private, no-store`).
- **Policies replace client defaults.** Both policies set `cache` and `next`, so a client created with caching defaults cannot turn `noStore` into a cached request, and vice versa.

### Tags

`defineCacheTags(resource)` returns `all()` (`products`), `detail(id, scope?)` (`products:id:42`, `products:tenant:acme:locale:tr:id:42`), and `scoped(scope)` (`products:locale:tr`). Segments are lowercase `a-z0-9._-`; each segment is validated separately, so a tenant id containing `:` is rejected instead of producing another scope's tag. At most 128 tags per request, 256 characters per tag.

Tag a response with every tag that should refresh it (usually `all()` plus the narrowest scope). Revalidate the narrowest tag that covers a change. Define tag factories next to the feature's query keys (`features/<name>/api/`).

### Revalidation

| Helper | Module | Behavior | Where |
| :--- | :--- | :--- | :--- |
| `revalidateCacheTags(tags)` | `@/lib/cache/revalidate.server` | Stale-while-revalidate (`revalidateTag(tag, "max")`): the next request gets the old entry and triggers a refresh | Route Handlers (webhooks), Server Actions |
| `revalidateCacheTags(tags, { immediate: true })` | same | Expires now (`{ expire: 0 }`): the next request waits for fresh data | Corrections that must not be served again |
| `expireCacheTagsForAction(tags)` | same | `updateTag`: the action's own response shows the change (read-your-own-writes) | Server Actions only |
| `revalidateRoutePath(path, type?)` | same | One concrete path, or every path of a pattern with `type` | Route Handlers, Server Actions |
| `revalidateLocalizedPath(path, type?)` | `@/i18n/cache.server` | The path in every locale | Route Handlers, Server Actions |

All helpers are `server-only` and validate their input before calling Next.js. Protect webhook Route Handlers (shared secret or signature, P8 patterns); revalidation endpoints are a denial-of-wallet target.

## 3. Client cache (TanStack Query)

Defaults (P7) are unchanged: `staleTime` 60 s, `gcTime` 5 min in the browser, no refetch on window focus, refetch on reconnect and on mount when stale, one retry for transient failures in the browser, no retries on the server or for mutations. TanStack Query is the only retry layer.

- **Deduplication:** concurrent reads of one key share one request; fresh data is served from the cache (tests).
- **SSR hydration:** prefetch with `getServerQueryClient()` and render `<HydrationBoundary state={dehydrate(queryClient)}>`. Hydrated data newer than `staleTime` is not fetched again on mount (test). Queries with `meta: { dehydrate: false }` stay on the server.
- **Locale partition:** the browser keeps one `QueryClient` per locale (`<QueryProvider cachePartition={locale}>`). A language switch starts from an empty cache. Still include the locale in query keys whose response depends on it.
- **Auth isolation (P8):** `createAuthCacheGuard` purges private queries on logout and user or tenant switch. The locale partition does not replace it.
- **Pagination:** `placeholderData: keepPreviousData` for paged lists; `useInfiniteQuery` for cursors. **Mutations:** invalidate the smallest set of keys; optimistic updates only with rollback (state-management guide).
- **Do not tune per page without a measurement.** Raise `staleTime` for data that rarely changes; do not set `staleTime: Infinity` for data other users can change.

## 4. Rendering performance

- **Server Components by default.** Push `"use client"` to the smallest interactive leaf. Server Components passed as `children` to providers stay on the server and are not re-rendered by provider state.
- **Providers:** one of each at the root (`ThemeProvider`, `QueryProvider`, `TooltipProvider`, `Toaster`, `NextIntlClientProvider`). Do not add a second `QueryProvider` or wrap routes in duplicate providers (structure test). The auth context value is memoized; select single fields from Zustand stores.
- **Code splitting:** heavy client widgets that are not visible on first paint load on demand.
  - Date fields and filters use `LazyCalendar` (`@/components/ui/calendar-lazy`), preloaded with `preloadCalendar` on pointer enter or focus of the trigger. Import `Calendar` directly only where it is visible on first paint.
  - Use `next/dynamic` (or `React.lazy`) with a `loading` fallback of the final size for editors, charts, maps, and similar. `ssr: false` only in Client Components and only when nothing must render on the server.
- **Memoization:** no blanket `useMemo`/`useCallback`/`memo`. Add them for a measured problem (React DevTools Profiler) or a referential-stability requirement (effect dependencies, context values).
- **Large tables:** client mode (`DataTable`) is fine up to about 10,000 rows (row model about 40 ms, sort or filter about 20 ms measured in Node.js on Apple silicon; expect 3–5× on mid-range phones). Use server mode beyond that. Pagination keeps the DOM at the page size, so the template does not virtualize.

## 5. Assets

- **Fonts:** the theme uses the system font stack: no font request, no swap shift. For a brand font use `next/font/local` with the file in the repository and assign its CSS variable to `--font-sans` in the root layout. `next/font/google` is a lint error because it downloads fonts during the build (builds must work offline).
- **Images:** `next/image` with `width` and `height`, or `fill` with `sizes`, so space is reserved (CLS). `preload` (Next.js 16; replaces `priority`) only on the image that is the largest element on first paint. Remote images need `images.remotePatterns` in `next.config.ts` and the origin in `additionalSources.img` (`src/config/security.ts`). Object URLs (upload previews) use a plain `<img>` with fixed dimensions.

## 6. Bundle budgets

`npm run check:performance` reads the last production build and checks `performance-budgets.json`:

- `sharedJsGzipKiB`: JavaScript every page loads (runtime plus root layout);
- `routes[route].initialJsGzipKiB` (or `defaultRoute`): JavaScript a page loads before hydration, gzip level 9, `nomodule` polyfills excluded, lazy chunks excluded;
- `totalCssGzipKiB`: all CSS;
- `staticRoutes`: routes that must stay prerendered;
- a budget for a route that no longer exists fails, so renames cannot silently drop a check.

Source of the numbers: `.next/diagnostics/route-bundle-stats.json` (the chunks referenced by each page's `<script>` tags), written by `next build`. Budgets are measured for the default build (`CSP_MODE=static`). `--report` prints the table without failing; `--budgets <file>` selects another budget file (the playground uses `performance-budgets.playground.json`).

Changing a budget: run `npm run analyze` (`next analyze`, Turbopack) to see what a route pulls in, fix accidental imports first (a client boundary too high, a barrel import, a heavy library in a shared component), and raise the budget only with a reason in the pull request.

### Baselines (gzip KiB, Next.js 16.4.6, Turbopack, `CSP_MODE=static`)

Standalone template:

| Measure | Before P12 | After P12 | Budget |
| :--- | ---: | ---: | ---: |
| Shared JS | 151.9 | 151.9 | 165 |
| `/[locale]` | 240.1 | 240.1 | 260 |
| `/[locale]/[...rest]` | 217.7 | 217.7 | 240 |
| `/_not-found` | 151.9 | 151.9 | 165 |
| Total CSS | 17.7 | 17.7 | 20 |

Playground (selected routes):

| Route | Before P12 | After P12 | Budget |
| :--- | ---: | ---: | ---: |
| `/[locale]/showcase/data-management` | 409.5 | 395.1 | 415 |
| `/[locale]/showcase/state` | 313.5 | 313.6 | 330 |
| `/[locale]/showcase/auth` | 315.3 | 315.6 | 335 |
| `/[locale]/showcase/networking` | 294.8 | 294.8 | 310 |
| `/[locale]/showcase/dashboard` | 270.3 | 269.9 | 285 (default) |
| `/[locale]` | 247.9 | 247.9 | 260 |
| Shared JS / total CSS | 152.6 / 34.4 | 152.6 / 34.5 | 165 / 38 |

Largest contributors to the home page (compressed, from `next analyze`): the Next.js/React runtime (most of the shared JavaScript), `tailwind-merge` 17, Radix menu and popper for the header dropdowns about 25, `@tanstack/query-core` 11, next-intl about 19 including the ICU parser, `sonner` 9, `lucide-react` 6.5 (tree-shaken). On form pages: `zod` 34, `react-hook-form` 15, `@tanstack/table-core` 13, and (now lazy) `react-day-picker` with `date-fns`.

## 7. Core Web Vitals

Targets (75th percentile of real users): **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1**.

- **Lab vs. field.** Lab tools (Lighthouse) load one page on one machine with synthetic throttling. They catch regressions and explain causes but are not the user experience. INP needs real interactions; the lab proxy is Total Blocking Time (TBT ≤ 200 ms). Field data uses the P14 Web Vitals reporter (`NEXT_PUBLIC_WEB_VITALS=true` → `/api/monitoring/vitals`); see the [Observability Guide](./observability.md). CrUX remains an external complement.
- **Lab procedure (monorepo):** `pnpm build` (or the playground build), then

  ```bash
  pnpm measure:vitals --routes /en,/en/showcase --runs 3 --json /tmp/vitals.json [--assert]
  ```

  It starts `next start`, warms each route, runs Lighthouse 12.8.2 (mobile profile, `pnpm dlx`, no dependency) N times, and prints medians. Chrome is required (`CHROME_PATH` if not found). `--throttling devtools` (default) applies throttling to the real load; `--throttling simulate` (Lighthouse's default) models it and overstates LCP on localhost because async chunks that finish before first paint count as blocking.
- **Comparable conditions:** same machine, production build, same routes, idle machine, median of at least three runs.

### Lab results (playground, mobile profile, median of 3)

| Route | Throttling | Score | LCP ms | CLS | TBT ms | FCP ms |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `/en` | devtools, before → after | 98 → 98 | 1956 → 1966 | 0 → 0 | 27 → 27 | 1956 → 1966 |
| `/en/showcase` | devtools | 98 → 98 | 1950 → 1946 | 0 → 0 | 25 → 23 | 1950 → 1946 |
| `/en/showcase/state` | devtools | 98 → 98 | 1934 → 1930 | 0 → 0 | 26 → 21 | 1934 → 1930 |
| `/en/showcase/dashboard` | devtools | 98 → 98 | 1960 → 1958 | 0 → 0 | 31 → 23 | 1960 → 1958 |
| `/en` | simulate | 94 → 94 | 3084 → 3087 | 0 → 0 | 16 → 26 | 912 → 916 |
| `/en/showcase/dashboard` | simulate | 92 → 92 | 3383 → 3386 | 0 → 0 | 28 → 29 | 1060 → 1061 |

The measured routes did not change (differences are run-to-run noise). The P12 bundle change affects pages with date fields, which require a session in the playground and are covered by the budget check instead. On every route LCP equals FCP: the largest element is text in the first paint, so LCP improvements come from less render-blocking work and faster server responses, not from images.

## 8. Playground demonstration

`/showcase/performance` (playground only, not in generated apps): an ISR page (`revalidate = 60`) with path revalidation and an interaction-gated `next/dynamic` calendar; `/caching` with `cachePolicy.public` vs. `noStore` reads against a fixture API (`API_BASE_URL=http://localhost:3000/api/playground`) and tag revalidation actions; `/streaming` with two independent Suspense boundaries.

## 9. Validation

- `pnpm test:performance`: cache policies and lifetimes, tags and scope collisions, policies through the HTTP client (defaults, credential refusal), revalidation helpers and locale fan-out, QueryClient deduplication, hydration without refetch, locale partitions, the budget checker on a synthetic build, and structure rules (lazy calendar, single partitioned provider, server-only helpers, no experimental caching, no `next/font/google`).
- `pnpm check:performance` (also in `pnpm check` and CI): playground budgets.
- `pnpm validate:standalone`: the tests above against a standalone copy, the template budgets, and production probes (Data Cache hit, one entry per locale, scoped tag revalidation, `noStore`, ISR `Cache-Control` and regeneration, security headers on cached and dynamic responses).

## 10. Limitations

- Budgets measure bytes on the wire, not rendering cost.
- Lab vitals are manual and machine-dependent; there is no CI gate for them.
- Root providers keep TanStack Query, tooltips, and toasts in every page until modules make them optional (P16).
- The Data Cache is per server instance by default. Multi-instance deployments need a shared cache handler (`cacheHandler`), which is a deployment decision, not a template default.
- Without Cache Components, only `fetch` results are cached across requests; other expensive computations need `React.cache` (per request) or an explicit caching decision.
