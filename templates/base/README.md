# Next Foundation App

A minimal, server-first [Next.js](https://nextjs.org) App Router application created from the Next Foundation base template. It is a standard Next.js project with no runtime dependency on Next Foundation tooling.

## Stack

| Package | Version |
| :--- | :--- |
| Next.js (App Router) | `16.4.6` |
| React / React DOM | `19.3.1` |
| TypeScript | `6.0.3` (strict, exact pin) |
| ESLint (flat config) / typescript-eslint | `^9.39.5` / `^8.74.0` |
| Prettier (+ Tailwind class sorting) | `^3.10.1` |
| Tailwind CSS (PostCSS plugin) | `^4.3.5` |
| shadcn/ui (Radix primitives, `radix-ui`) | CLI `^4.23.1` / `^1.8.1` |
| class-variance-authority / clsx / tailwind-merge | `^0.7.1` / `^2.1.1` / `^3.7.1` |
| lucide-react (icons) / sonner (toasts) | `^1.82.0` / `^2.0.8` |
| next-themes (light/dark/system) | `^0.4.6` |
| Zod (environment and response validation) | `^4.6.7` |
| TanStack Query / Devtools (server state in the browser) | `^5.108.4` |
| Zustand (client state, opt-in per feature) | `^5.1.0` |
| next-intl (locale routing, messages, formatting) | `^4.16.2` |
| schema-dts (JSON-LD types, development only) | `^2.1.0` |
| Vitest / Testing Library / MSW / Playwright | `5.1.2` / `^16.3` / `^2.12` / `^1.55` |
| Node.js | `>=24.11.0` |

## Getting started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000); it redirects to your preferred locale (`/en` or `/tr`). Other package managers work too (`npm install`, `npm run dev`).

## Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `dev` | `next dev` | Development server with Fast Refresh |
| `build` | `next build` | Production build (includes type checking) |
| `start` | `next start` | Serve the production build |
| `typecheck` | `next typegen && tsc --noEmit` | Generate Next.js route types, then type-check without building |
| `lint` / `lint:fix` | `eslint . --max-warnings 0` / `eslint . --fix` | Lint (architecture boundaries, type-aware rules, imports); warnings fail |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` | Format or verify formatting |
| `analyze` | `next analyze` | Interactive bundle analyzer for the Turbopack production build |
| `check:performance` | `node scripts/check-performance-budgets.mjs` | Checks the last build against `performance-budgets.json` (JavaScript and CSS sizes, static routes) |
| `test` / `test:watch` | `vitest run` / `vitest` | Unit, component, and MSW integration tests |
| `test:coverage` | `vitest run --coverage` | Same suite with V8 coverage reports under `coverage/` |
| `test:e2e` | `playwright test` | Critical Chromium journeys against `next start` (run `pnpm build` first; install browsers with `pnpm exec playwright install chromium`) |
| `check` | format:check → lint → typecheck → test → build → check:performance | Every quality gate, stopping at the first failure |
| `prepare` | `node scripts/prepare-hooks.mjs` | Installs Git hooks on install; never fails the install |

## Project structure

```text
src/
├── app/            # App Router routes, layouts, and route-level boundaries
│   ├── [locale]/         # Every page lives under the locale segment (`/en`, `/tr`)
│   │   ├── layout.tsx        # <html lang dir>, providers, static params for each locale
│   │   ├── page.tsx          # Starter landing page — replace it
│   │   ├── [...rest]/page.tsx  # Unknown localized paths render the localized 404
│   │   ├── error.tsx         # Localized route error boundary (Client Component)
│   │   ├── not-found.tsx     # Localized 404 page (Client Component)
│   │   └── opengraph-image.tsx # Generated Open Graph image (no external fonts)
│   ├── layout.tsx        # Pass-through root layout (the locale layout renders <html>)
│   ├── not-found.tsx     # 404 for paths outside any locale
│   ├── global-error.tsx  # Localized root error boundary with its own <html>/<body>, no providers
│   ├── robots.ts, sitemap.ts  # robots.txt and sitemap.xml from the indexing policy
│   └── icon.svg          # App icon (favicon)
├── proxy.ts          # Locale negotiation, auth pre-check, X-Robots-Tag, nonce CSP (nonce mode)
├── components/
│   ├── ui/               # shadcn/ui primitives (owned source; edit freely)
│   ├── shared/
│   │   ├── auth/         # AuthGuard, GuestGuard, PermissionGuard, RoleGuard (UX only)
│   │   ├── content/      # PageContainer, PageHeader, SectionHeader, ContentCard
│   │   ├── feedback/     # EmptyState, ErrorState, ForbiddenState, LoadingState, PageSkeleton, RouteError
│   │   ├── navigation/   # Breadcrumbs, SkipToContent, UserMenu
│   │   ├── confirm-dialog.tsx  # Controlled confirmation dialog (Client Component)
│   │   ├── json-ld.tsx         # Escaped JSON-LD <script> for structured data
│   │   ├── language-switcher.tsx  # Accessible locale menu (Client Component)
│   │   └── theme-switcher.tsx  # Light / Dark / System menu (Client Component)
│   └── layouts/          # AppShell, AppHeader, DashboardLayout, PublicLayout, AuthLayout
├── test/             # Vitest setup, renderWithProviders, fixtures, MSW handlers
├── config/
│   ├── env.server.ts     # Server-only environment contract (`server-only`)
│   ├── env.client.ts     # Public NEXT_PUBLIC_* environment contract
│   ├── parse-env.ts      # Shared Zod validation helper
│   ├── security.ts       # CSP mode, reporting, allowed origins, HSTS
│   └── site.ts           # Site name and optional organization for metadata and JSON-LD
├── hooks/
│   ├── use-auth.ts       # useAuth, useSession, usePermission, useRole (Client)
│   └── use-search-param-updates.ts  # Change some URL search parameters, keep the others (Client)
├── i18n/             # Locale config, routing, navigation, request config, message loading, formats, validation messages
├── lib/
│   ├── api/              # HTTP client: http-client, server (`serverApi`), client (`clientApi`), errors, types
│   ├── auth/             # AuthAdapter contract, RBAC predicates, redirects, nav filtering, REST adapter, server/*, client/*
│   ├── errors/           # Safe error normalization, redaction, errorResponse and runAction (`server.ts`)
│   ├── query/            # createQueryClient, retry policy, getQueryClient, getServerQueryClient (`server-only`)
│   ├── security/         # CSP and security header builders, nonce reader (`nonce.server.ts`)
│   ├── seo/              # Trusted URLs, indexing policy, metadata builder, sitemap entries, structured data
│   └── state/            # Zustand helpers: createStoreContext, createSafeJsonStorage
├── providers/
│   ├── auth-provider.tsx   # Scoped client session provider (`PublicSession` only)
│   ├── client-messages-provider.tsx  # Adds message namespaces for one client subtree
│   ├── theme-provider.tsx  # next-themes provider (Client Component)
│   ├── query-provider.tsx  # TanStack Query provider, development-only Devtools (Client Component)
│   └── query-devtools.tsx  # Lazy-loaded Devtools (development only)
├── styles/
│   └── globals.css       # Tailwind CSS entry point, design tokens, base styles
├── types/
│   ├── navigation.ts     # NavGroup / NavItem / NavLink / BreadcrumbEntry
│   └── pagination.ts     # PageParams / CursorParams / PageResponse / CursorResponse
└── utils/
    ├── cn.ts             # cn(): clsx + tailwind-merge
    ├── navigation.ts     # Active-link matching and navigation filtering
    └── search-params.ts  # Pure URL search-parameter helpers
messages/
├── en/, tr/              # One JSON catalog per namespace (common, navigation, forms, validation, ...)
components.json           # shadcn/ui configuration
```

Import from `src/` with the `@/*` alias, for example `import { serverEnv } from "@/config/env.server"`.

## Code quality

Everything is self-contained and uses only published packages:

- **ESLint flat config** (`eslint.config.mjs`): Next.js Core Web Vitals, React Hooks, accessibility, and type-aware typescript-eslint rules (`projectService`). It also enforces the architecture: layers import only downward, features expose only `index.ts`/`server.ts` and never import each other, import cycles are errors, and Client Components cannot import `server-only` or `*.server.*` modules. To allow a deliberate cross-feature import, add an `allow` policy after the cross-feature `disallow` policy in `eslint.config.mjs`.
- **Prettier** (`prettier.config.mjs`): double quotes, 100 columns, Tailwind class sorting. Import order is handled by ESLint (`simple-import-sort`).
- **Git hooks** (Husky): `pre-commit` runs lint-staged (ESLint + Prettier on staged files), and `commit-msg` runs Commitlint ([Conventional Commits](https://www.conventionalcommits.org): `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`, `build`, `style`, `revert`). Hooks are installed by `prepare` during install and skipped without a Git repository, with `HUSKY=0`, or in CI. After `git init`, run `pnpm run prepare`. Bypass once with `HUSKY=0 git commit ...`. Run `pnpm check` in CI as well; hooks are only a convenience.
- **Editor:** `.editorconfig` and `.vscode/` settings and extension recommendations.
- **TypeScript is pinned to `6.0.3`** because typescript-eslint does not support TypeScript 7 yet. Upgrade only when the ESLint tooling officially supports it.

## Conventions

- **Server Components by default.** Add `"use client"` only to small interactive leaf components.
- **Server secrets** are read only in modules that start with `import "server-only"`, so importing them from client code fails the build.
- **Styling** uses Tailwind CSS v4 with CSS-first configuration in `src/styles/globals.css`. Use semantic token utilities (`bg-primary`, `text-muted-foreground`, `border-input`) instead of palette colors.
- **Fonts** use the system font stack (Tailwind's default `font-sans`), so builds never download fonts. Add `next/font` when the design calls for a custom typeface and point `--font-sans` (or `--font-heading`) at it.
- **AI agent rules.** When `next dev` detects an AI coding agent it writes a managed block to `AGENTS.md`. Commit the file, or set `agentRules: false` in `next.config.ts` to opt out.

## Design system and theme

- **Components** are [shadcn/ui](https://ui.shadcn.com) primitives on Radix in `src/components/ui/`: Accordion, Alert, Alert Dialog, Avatar, Badge, Breadcrumb, Button, Card, Checkbox, Collapsible, Dialog, Dropdown Menu, Input, Label, Popover, Radio Group, Scroll Area, Select, Separator, Sheet, Sidebar, Skeleton, Sonner, Switch, Tabs, Textarea, Toggle, Toggle Group, Tooltip. `sidebar.tsx` has local changes listed at the top of the file; keep them if you re-run `shadcn add sidebar`. Variants use `cva`; merge classes with `cn` from `@/utils/cn`.
- **Tokens** are OKLCH CSS variables in `globals.css` (`:root` for light, `.dark` for dark): `background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `success`, `warning`, `info` (each with a `-foreground` pair), `border`, `input`, `ring`, and `radius`. Rebrand by changing the values, not the names, and keep WCAG AA contrast (4.5:1 for text, 3:1 for `input` and `ring`) in both themes.
- **Theme:** `ThemeProvider` (next-themes) applies light, dark, or the system preference before first paint and remembers the choice. `<html suppressHydrationWarning>` covers only the class and `color-scheme` it sets. UI primitives never import `next-themes`; they follow the theme through the tokens. To drop theming, delete the provider and switcher, remove them and `suppressHydrationWarning` from the layout and page, and uninstall `next-themes`.
- **Toasts:** a single `<Toaster />` is mounted in the root layout. Call `toast.success()`, `toast.error()`, `toast.warning()`, or `toast.info()` from `sonner` in Client Components.
- **Adding components:** `pnpm exec shadcn add <name>` (uses the installed `shadcn` dev dependency), then change the generated `import { cn } from "cn"` to `@/utils/cn` and run `pnpm remove cn` (ESLint reports it until you do), then `pnpm lint:fix && pnpm format`.
- **Accessibility:** label every control, set `aria-invalid` and `aria-describedby` on invalid fields, give icon-only buttons an `aria-label`, and pair status colors with text or an icon. Animations are disabled when the operating system requests reduced motion.

## Layouts and shared components

- **Layouts** (`src/components/layouts/`) are Server Components used from a route segment's `layout.tsx`: `DashboardLayout` (collapsible sidebar, drawer on small screens, sticky header), `PublicLayout` (header with responsive navigation, footer), `AuthLayout` (centered or split screen), and the `AppShell` / `AppHeader` building blocks. Every option is a slot (`ReactNode`) or plain data; pass icons as elements (`icon: <UsersIcon />`). Only `src/app/` may import layouts, and layouts never import the theme module: pass `<ThemeSwitcher />` through the `themeSwitcher` slot.
- **Navigation** is typed data (`NavGroup[]` from `@/types/navigation`) that you define, for example in `src/config/navigation.ts`. Links match by path segment by default (`/users` is active on `/users/42` but not on `/users-old`); use `match: "exact"` for overview pages. `filterNavGroups` hides links for a user, but hiding a link is not access control: check permissions on the server for every route and action.
- **Sidebar preference:** the sidebar stores its state in the `sidebar_state` cookie. Read it in the layout and pass `defaultSidebarOpen={cookie !== "false"}` to avoid a flash (this makes the segment dynamic).
- **Breadcrumbs** take explicit items with labels you provide; never show raw route IDs.
- **Shared components** (`src/components/shared/`): `PageContainer`, `PageHeader`, `SectionHeader`, `ContentCard`, `EmptyState`, `ErrorState` (generic text and an optional error digest, never the raw error), `ForbiddenState` (presentational only), `LoadingState`, `PageSkeleton`, `UserMenu` (props only, no session), and `ConfirmDialog`.
- **`ConfirmDialog`** is controlled (`open`, `onOpenChange`). While the promise from `onConfirm` is pending it ignores repeated clicks and blocks dismissal; if the promise rejects, the dialog stays open and the error goes to `onError` (or is re-thrown when `onError` is omitted).

## API and networking

`src/lib/api/` is a small HTTP client over native `fetch` with no extra dependencies. Use `serverApi` (`@/lib/api/server`, server only) in Server Components, Server Actions, and Route Handlers, and `clientApi` (`@/lib/api/client`) in Client Components. Create more clients with `createHttpClient({ baseUrl })` for other backends.

```ts
import { z } from "zod";

import { isApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

const users = z.array(z.object({ id: z.string(), name: z.string() }));

try {
  const list = await serverApi.get("/users", { query: { active: true }, schema: users });
} catch (error) {
  if (isApiError(error)) console.error(error.kind, error.status, error.requestId);
  throw error;
}
```

- **Schemas validate; generics do not.** `get<User>()` is only a compile-time promise. Pass a Zod `schema` for data you do not control; the result type is inferred from it.
- **Errors are normalized** into `ApiError` (`http`, `network`, `timeout`, `cancelled`, `parse`, `response-validation`, `invalid-request`) with safe messages. Raw response bodies, headers, credentials, and stack traces are never exposed.
- **Timeouts and cancellation:** one 15 s deadline per operation (retries included); pass `signal` to cancel.
- **Retries are off by default.** `retry: true` retries `GET`/`HEAD` up to twice with exponential backoff and jitter on network errors and `408`, `429`, `502`, `503`, `504`; `Retry-After` is honored. `401`/`403`, cancellations, and unsafe methods are never retried (`POST`/`PATCH` only with an `Idempotency-Key`).
- **Endpoints are paths** inside the configured base URL. Absolute and protocol-relative URLs are rejected, so user input cannot redirect a request to another host. This is a path guard, not SSRF protection.
- **Authentication and token refresh** live in `src/lib/auth/server/api.ts` (`serverAuthenticatedApi` / `mutableAuthenticatedApi`), keeping `src/lib/api/` itself auth-free.
- **Caching:** `cache` and `next: { revalidate, tags }` are passed to `fetch`; set them with a cache policy (see [Performance and caching](#performance-and-caching)). Cached requests that carry `Authorization` or `Cookie` headers are refused unless `allowAuthenticatedCache` is set.
- **Tests:** inject a fake `fetch` through `createHttpClient({ baseUrl, fetch })`.

## State management

Each piece of state has one owner: Server Components for data the server renders, TanStack Query for server data the browser keeps or mutates, the URL for shareable view state, Zustand for client state shared across components, and `useState` for the rest. Never copy server data into a Zustand store.

- **`createQueryClient()`** (`src/lib/query/`) sets the defaults (60 s `staleTime`, no refetch on window focus, one retry for transient failures only, no mutation retries). TanStack Query is the only retry layer: leave `retry` off on the HTTP clients.
- **Server:** `getServerQueryClient()` (`server-only`) returns one client per request. Prefetch with it, then render `<HydrationBoundary state={dehydrate(queryClient)}>`. **Browser:** `QueryProvider` (already in the root layout) keeps one stable client per locale, so a language switch never shows data cached for the previous locale. The Devtools load in development only.
- **Per feature:** a key factory, `queryOptions` created from an API object (`clientApi` in the browser, `serverApi` on the server), and mutation options in `features/<name>/api/`. Forward the `signal`; invalidate the smallest set of keys; keep toasts and redirects in the component that calls `mutate`.
- **Zustand:** create stores with `createStore` factories (never a module-level `create()`), scope them with `createStoreContext`, select single fields (or use `useShallow`), and read `localStorage` through `createSafeJsonStorage` with `skipHydration` so the first render matches the server.
- **URL state:** parse `searchParams` with a Zod schema that uses `.catch(default)`, and change parameters with `applySearchParamUpdates` so unrelated ones survive.
- A complete example (list, detail, optimistic rename, infinite list, selection store, density preference) exists in the Next Foundation playground at `/showcase/state`; it is not part of this template.

## Authentication and authorization

`src/lib/auth/` provides a vendor-neutral, server-first session and RBAC foundation with zero extra npm dependencies:

- **Backend-independent `AuthAdapter`** (`src/lib/auth/contracts.ts`) with a reference REST implementation (`createRestAuthAdapter` in `src/lib/auth/adapters/rest-adapter.ts`).
- **Server-managed `HttpOnly` cookies** (`src/lib/auth/server/cookies.ts`, `session-codec.ts`): `__Host-nf_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) in production and `nf_session` on local HTTP development, supporting compact `opaque` handles (HMAC-SHA256) or `AES-256-GCM` sealed `token` envelopes (`<= 3,800` bytes).
- **Zero tokens in browser storage:** client code (`AuthProvider`, `useAuth`, `useSession`, `useRole`, `usePermission`) receives only `PublicSession` (`{ user, expiresAt }`). Raw access/refresh tokens stay inside `server-only` modules (`src/lib/auth/server/*`).
- **Server enforcement:** protect Server Components (`requireSession`, `protectAuthorizedPage`), Server Actions (`requirePermission`, `requireRole`), and Route Handlers (`authorizeRouteHandler`, `verifyCsrfRequest`). Client guards (`AuthGuard`, `GuestGuard`, `RoleGuard`, `PermissionGuard`) and `filterNavigationByAccess()` are UX helpers only.
- **Single-flight refresh & cache isolation:** `createRefreshCoordinator` coalesces concurrent refreshes per session on the server; `scopedQueryKey`, `clearPrivateQueryCache`, and `createAuthCacheGuard` isolate TanStack Query caches across logout and user/tenant switches while preserving `meta: { authScope: "public" }`.
- An interactive showcase exists in the Next Foundation playground at `/showcase/auth`; it is not part of this template.

## Internationalization

[next-intl](https://next-intl.dev) provides locale routing, messages, and formatting. Locales are `en` (default) and `tr`, and every URL starts with one (`/en/...`, `/tr/...`).

- **Locales** are listed in `src/i18n/config.ts`. To add one, add it to `locales` and `localeDefinitions` (names, text direction, Open Graph locale) there and to `dateFnsLocales` in `src/i18n/date-locale.ts`, then add `messages/<locale>/` with every namespace; the catalog tests fail until all keys match.
- **Every localized `layout.tsx` and `page.tsx`** starts with `await resolveRequestLocale(params)` (`@/i18n/server`). It rejects unknown locales and keeps the route statically rendered. Type route props explicitly with `LocaleParams` instead of the generated `PageProps` / `LayoutProps` globals.
- **Links and redirects** use `Link`, `redirect`, `useRouter`, and `usePathname` from `@/i18n/navigation`, which add the locale prefix. Use `localizeHref(path, locale)` for plain strings such as auth `returnTo` targets.
- **Messages** are split into namespaces (`messages/<locale>/<namespace>.json`) and typed: unknown keys fail the type check. Server Components use `getTranslations`. Client Components receive only the `common` and `errors` namespaces by default; wrap a client subtree in `ClientMessagesProvider` to add more. A missing message throws outside production; in production it falls back to the English text and is logged.
- **Formatting** (dates, numbers, relative time) uses the shared formats in `src/i18n/formats.ts` with an explicit time zone, so the server and the browser render the same text.
- **Validation messages** come from translated Zod error maps (`src/i18n/validation.ts`) created per request, never from a global locale. Backend error codes map to messages; unknown codes use a generic message.
- **Not translated:** log messages, error codes, and other technical identifiers.

## SEO

- **Site URL:** canonical URLs, `hreflang` alternates, the sitemap, Open Graph, and JSON-LD use `NEXT_PUBLIC_APP_URL`, never the request's `Host` header. Without it, pages have no canonical URL and are never indexable.
- **Indexing is off unless you turn it on.** A site is indexable only with `SITE_INDEXING=index`, `DEPLOYMENT_ENV=production`, a production build, and an `https` `NEXT_PUBLIC_APP_URL`. Otherwise every page is `noindex`, the sitemap is empty, and the Proxy adds `X-Robots-Tag: noindex, nofollow`. `robots.txt` still allows crawling so crawlers can see the `noindex`.
- **Page metadata:** build it with `buildLocalizedMetadata` (`@/i18n/seo.server`) in `generateMetadata`. It sets the title, description, canonical URL, `hreflang` with `x-default`, robots, Open Graph, and Twitter card. Pages that must never be indexed pass `noindex: true`.
- **Structured data:** `<JsonLd>` renders escaped JSON-LD from typed builders (`buildLocalizedWebSiteJsonLd` and `buildLocalizedBreadcrumbJsonLd` in `@/i18n/seo.server`; `Organization` in `src/lib/seo/structured-data.ts`, rendered only when `siteConfig.organization` is filled in with real data).
- **Sitemap:** list public, indexable routes in `src/app/sitemap.ts`; each entry includes its locale alternates.

## Security and error handling

- **Security headers** are sent on every response from `next.config.ts`: a Content Security Policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that disables unused powerful features, `X-Frame-Options: DENY`, and `Cross-Origin-Opener-Policy: same-origin`. HSTS is added only for a production build whose `NEXT_PUBLIC_APP_URL` is `https`. Headers are resolved at build time: rebuild after changing them.
- **Content Security Policy.** The default (`CSP_MODE=static`) keeps pages statically rendered and allows inline scripts, because prerendered HTML cannot carry a per-request nonce; `eval`, plugins, framing, and foreign origins stay blocked. `CSP_MODE=nonce` sends a fresh nonce per request with `'strict-dynamic'` and no inline scripts, and renders every page dynamically. Use the same value for `next build` and `next start`.
- **Third-party origins** (images, scripts, APIs) go into `additionalSources` in `src/config/security.ts`, one exact origin per entry. Wildcards fail at startup. An absolute `NEXT_PUBLIC_API_BASE_URL` is allowed automatically.
- **Rolling out a stricter policy:** set `CSP_REPORT_ONLY=true` and `CSP_REPORT_URI`, watch the reports, then enforce. Zod reports one harmless `script-src` violation (`eval`) per page load where it parses in the browser; filter it out.
- **Errors.** Route Handlers return `errorResponse(error, { requestId: requestIdFrom(request) })` and Server Actions wrap their body in `runAction(...)` (`@/lib/errors/server`): clients get a safe kind, status, request id, and field errors, never the error message or stack; server failures are structured-logged with credentials redacted (optional Sentry). Both keep `redirect()` and `notFound()` working.
- **Error pages.** `[locale]/error.tsx` shows a localized message for the error's kind, a retry button when retrying can succeed, and the request id or digest as a support reference. Add an `error.tsx` with `<RouteError as="h2" labels={useRouteErrorLabels()} … />` to a segment to keep its layout on screen. `global-error.tsx` covers failures of the locale layout without any provider.
- **Lint rules** reject `eval`, `new Function`, `javascript:` URLs, raw HTML (`dangerouslySetInnerHTML`, `innerHTML`, `document.write`), and `NEXT_PUBLIC_*` variables named like secrets.

## Performance and caching

- **Rendering.** Pages are static by default; keep them that way unless they need request data. Use `export const revalidate = <seconds>` for public pages that may be slightly old (ISR), and request data (`cookies()`, `headers()`, `connection()`, `searchParams`) only where the page is personal. Wrap slow, independent parts of a dynamic page in `<Suspense>` with a fallback of the same size, so the page shell streams first without layout shift. `check:performance` fails when a route listed in `staticRoutes` stops being prerendered.
- **Server data cache.** Every server read chooses a policy from `@/lib/cache/policies`: `cachePolicy.public({ revalidate: "hours", tags })` for responses that are identical for everyone who sends the same request, or `cachePolicy.noStore()` for anything personal. The Data Cache is shared by all users: put tenant and locale into the URL (the cache key), never rely on tags for separation, and never cache a response that depends on a session. Lifetimes (`minutes`, `hours`, `days`, …) match Next.js `cacheLife` profiles.
- **Revalidation.** Name tags with `defineCacheTags("products")` (`all()`, `detail(id, scope)`, `scoped({ tenant, locale })`) and refresh them with `revalidateCacheTags` (stale-while-revalidate, or `{ immediate: true }`) from Route Handlers and Server Actions, or `expireCacheTagsForAction` in a Server Action that must show its own change. Refresh pages with `revalidateRoutePath`, or `revalidateLocalizedPath` (`@/i18n/cache.server`) for every locale at once.
- **Cache Components (`"use cache"`) are not enabled.** With Next.js 16.4 they require every runtime data access to sit inside `<Suspense>` and conflict with the nonce CSP mode; the fetch-level policies above cover the same needs.
- **Code splitting.** Heavy client widgets that are not visible on first paint load on demand: date fields and filters use `LazyCalendar` (`@/components/ui/calendar-lazy`), which downloads the calendar when a popover opens. Use `next/dynamic` or `React.lazy` with a fallback of the final size for similar cases; keep `"use client"` on the smallest component that needs it.
- **Fonts and images.** The theme uses the system font stack (no font download, no font-swap layout shift). Add a brand font with `next/font/local` and a file in the repository; `next/font/google` is blocked by lint because it downloads fonts during the build. Use `next/image` with `width`/`height` (or `fill` with `sizes`) for every image, and `preload` only for the image that is the largest element on first paint. Remote images need `images.remotePatterns` and the origin in `additionalSources` (`src/config/security.ts`).
- **Budgets.** `performance-budgets.json` limits the gzip size of the JavaScript each page loads before hydration, the shared JavaScript, and total CSS, measured from the build output. Baseline of this template (Next.js 16.4, default CSP mode): shared 151.9 KiB, `/[locale]` 240.1 KiB, CSS 17.7 KiB. Raise a budget only with a reason; run `npm run analyze` to see which modules a route pulls in. `check:performance --report` prints the numbers without failing.
- **Core Web Vitals targets:** LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1, measured on production builds. Budgets and lab runs catch regressions; field data uses the opt-in Web Vitals reporter (below).

## Observability and monitoring

- **Structured logs.** `serverLogger` / `clientLogger` emit one JSON line per event. Server logs always run through `redact`. Set `LOG_LEVEL` (`debug` \| `info` \| `warn` \| `error`).
- **Correlation.** The Proxy ensures `x-request-id` on matched requests and responses. Use `runWithRequestContext` in Route Handlers when nesting async work.
- **OpenTelemetry.** `src/instrumentation.ts` registers `@vercel/otel` only when `OTEL_ENABLED=true` or `OTEL_EXPORTER_OTLP_ENDPOINT` is set. No collector required for local or CI runs.
- **API metrics.** P6 clients log latency, failures, and timeouts through hooks (disable with `MONITORING_API_METRICS=false`).
- **Web Vitals.** Set `NEXT_PUBLIC_WEB_VITALS=true` to mount the reporter (async chunk). Optional `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` posts metrics; otherwise the client logger records them. The base template ships `/api/health` only—add a vitals intake route if you need one.
- **Sentry.** Optional: install `@sentry/nextjs` and set `SENTRY_DSN`. The adapter is a dynamic import; without them, reporting is logs only.

## Docker and deployment

- **Standalone output.** `next.config.ts` sets `output: "standalone"` for multi-stage container images. `next start` and Vercel still work.
- **Dockerfile / Compose.** Build with `docker build -t my-app .` or verify locally with `docker compose up --build`. The image runs as non-root (`nextjs`), listens on `3000`, and uses `SIGTERM` for graceful shutdown.
- **Health.** `GET /api/health` returns `{"status":"ok"}` with no environment or secret material. Compose and the image `HEALTHCHECK` probe it.
- **Secrets.** Pass runtime values (`AUTH_SECRET`, `API_BASE_URL`, …) via the orchestrator or Compose `env_file`. Only public `NEXT_PUBLIC_*` values may be Docker build args.
- **CI templates.** `.github/workflows/ci.yml`, `.gitlab-ci.yml`, and `.github/dependabot.yml` are ready for generated apps. See [Deployment Guide](../../docs/guides/deployment.md).

## Environment variables

Copy `.env.example` to `.env.local` for local overrides. Local env files are ignored by Git; only `.env.example` is committed.

| Variable | Scope | Required | Description |
| :--- | :--- | :---: | :--- |
| `NODE_ENV` | Server | No | Set by Next.js; validated as `development`, `test`, or `production` |
| `NEXT_PUBLIC_APP_URL` | Public | No | Canonical origin of the deployed app (`https://example.com`): metadata base, canonical and `hreflang` URLs, sitemap, Open Graph, JSON-LD |
| `DEPLOYMENT_ENV` | Server | No | `development`, `preview`, `staging`, or `production`; only `production` can be indexed |
| `SITE_INDEXING` | Server | No | `index` or `noindex` (default); `index` takes effect only together with the other indexing conditions |
| `API_BASE_URL` | Server | No | Absolute `http(s)` base URL of the backend for `serverApi`. Required only when `serverApi` is used |
| `NEXT_PUBLIC_API_BASE_URL` | Public | No | Backend base URL for `clientApi`: an absolute `http(s)` URL or a same-origin path such as `/api`. Required only when `clientApi` is used |
| `AUTH_API_BASE_URL` | Server | No | Upstream auth API base URL (falls back to `API_BASE_URL` when unset) |
| `AUTH_SESSION_STRATEGY` | Server | No | `opaque` (default) or `token` (`AES-256-GCM` sealed session cookie) |
| `AUTH_SECRET` | Server | When `token` | `>= 32`-character secret for `HKDF-SHA256` / `AES-256-GCM` cookie encryption, opaque HMAC signing, and CSRF binding |
| `AUTH_TRUSTED_ORIGINS` | Server | No | Comma-separated additional trusted origins for mutation CSRF checks |
| `AUTH_TRUST_PROXY` | Server | No | `true` or `false`; opt-in trust for `X-Forwarded-Host` / `X-Forwarded-Proto` |
| `SKIP_ENV_VALIDATION` | Server | No | `true` or `false`; skips conditional required checks during isolated CI/Docker asset builds |
| `CSP_MODE` | Build and server | No | `static` (default: pages stay static) or `nonce` (per-request nonce, every page dynamic) |
| `CSP_REPORT_ONLY` | Build and server | No | `true` sends the policy as `Content-Security-Policy-Report-Only` |
| `CSP_REPORT_URI` | Build and server | No | Root-relative path or `https` URL that receives CSP violation reports |
| `LOG_LEVEL` | Server | No | `debug` \| `info` \| `warn` \| `error` (defaults by `NODE_ENV`) |
| `OTEL_SERVICE_NAME` | Server | No | OpenTelemetry service name (default `next-foundation-app`) |
| `OTEL_ENABLED` | Server | No | `true` / `false`; when unset, enables only if `OTEL_EXPORTER_OTLP_ENDPOINT` is set |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Server | No | OTLP collector URL; leave empty for no tracing |
| `OTEL_TRACES_SAMPLER_ARG` | Server | No | Trace sample rate in `[0, 1]` |
| `MONITORING_API_METRICS` | Server | No | `false` disables HTTP client metric logs (default on) |
| `SENTRY_DSN` | Server | No | Optional https Sentry DSN; requires installing `@sentry/nextjs` |
| `SENTRY_ENVIRONMENT` | Server | No | Optional Sentry environment tag |
| `NEXT_PUBLIC_WEB_VITALS` | Public | No | `true` mounts the Core Web Vitals reporter |
| `NEXT_PUBLIC_WEB_VITALS_ENDPOINT` | Public | No | Optional root-relative or https intake URL for vitals |

- Server variables are declared in `src/config/env.server.ts`; public variables in `src/config/env.client.ts`. Monitoring flags also resolve in `src/config/monitoring.ts`.
- Only non-sensitive values may use the `NEXT_PUBLIC_` prefix. They are inlined into client JavaScript **at build time**, so changing them requires a rebuild (including Docker image rebuilds).
- Server-only variables are read at **runtime** and must be supplied by the process environment or container orchestrator—never baked into image layers.
- Each public variable must be referenced as a literal `process.env.NEXT_PUBLIC_*` expression so Next.js can inline it.
- Validation runs when an env module is first evaluated: during `next build` for prerendered routes, and when the server renders a route at runtime. Invalid values fail with a message that lists variable names and reasons, never the values.
- Empty values are treated as unset.
- Deployment details (Docker, Vercel, CI): [docs/guides/deployment.md](../../docs/guides/deployment.md).
