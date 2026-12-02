# ADR-0020: Internationalization and SEO Architecture

## Status

Accepted (Verified in P10)

## Context

P10 adds localized routing, messages, formatting, and validation (`i18n` module candidate) and technical SEO (`seo` module candidate) to `templates/base`, on top of the layouts (P5), the auth Proxy and redirects (P8), and the form builders (P9). Findings while implementing it:

1. **`next-intl` 4.16.2 is compatible** with Next.js 16.4.6, React 19.3.1, TypeScript 6.0.3, and Zod 4.6.7 (install, type-check, lint, Node-runner tests against the real middleware and ICU formatter, production builds, browser checks). It installs `@swc/core` and `@parcel/watcher` for its optional message extractor; pnpm blocks their install scripts unless reviewed, and both ship prebuilt binaries.
2. **Static rendering needs the request locale set explicitly.** Without `setRequestLocale` in every page and layout, `getTranslations()` and next-intl's `Link` in Server Components read request headers, and every route becomes dynamic.
3. **Next.js renders `loading.tsx` outside the layout's request scope.** A server translation in a loading boundary read headers and made every page below it dynamic.
4. **A loading boundary above all pages breaks status codes.** With `[locale]/loading.tsx`, each response streams, so its status is fixed at `200` before `notFound()` or `redirect()` runs: unknown URLs became soft 404s, and the P8 `requireSession` redirect became a client-side redirect with status `200`. P9's root `loading.tsx` already had this effect on redirects.
5. **Next.js resolves `[locale]/not-found.tsx` for invalid `[locale]` values** (for example `/unknown.txt`, which the Proxy skips and which matches `[locale]`), before any locale is set. A server `generateMetadata` there called `getTranslations()`, read headers during the static render, and returned `500` ("changed from static to dynamic at runtime").
6. **`notFound()` outside a Suspense boundary renders an error shell.** In Next.js 16.4.6 the response is `404` with `noindex`, but the HTML is `<html id="__next_error__">`; the not-found UI renders in the browser from the inlined RSC payload (`app-render` error recovery).
7. **A locale switch remounts the locale layout.** The `[locale]` segment changes, so everything below `[locale]/layout.tsx` mounts again: focus fell to `<body>` after switching, and `next-themes`' inline script, created in the browser, triggered React 19's "Encountered a script tag" error in development. Client-rendered not-found pages hit the same warning.
8. **Zod's global configuration is process-wide.** On the server, `z.config({ localeError })` would leak one request's locale into concurrent requests.
9. **`NODE_ENV=production` does not identify production deployments.** Preview and staging deployments run production builds, and static pages, robots.txt, and the sitemap are generated at build time from the build's environment, while the deployment's environment is only known at request time.
10. **Without `metadataBase`, Next.js resolves the Open Graph image against `http://localhost:<port>`** and logs a warning.

## Decision

1. **Dependencies.**
   - `next-intl` (`^4.16.2`) in `templates/base`, registered with its plugin in `next.config.ts`.
   - `schema-dts` (`^2.1.0`) as a dev dependency, imported with `import type` only (structure test).
   - No `next-i18next`, `i18next`, `react-intl`, `next-seo`, Moment.js, or another i18n or SEO framework (structure test).
   - `allowBuilds: { "@swc/core": false, "@parcel/watcher": false }` in the root and template `pnpm-workspace.yaml`. The materializer does not copy the template's workspace file into the playground, which is a package of the monorepo.
2. **Locale configuration.** `src/i18n/config.ts` holds `locales` (`en`, `tr`), `defaultLocale` (`en`), `localeDetection`, `defaultTimeZone` (`UTC`), and per-locale native name, direction, and `og:locale`. Everything else derives from it.
3. **Routing.**
   - `localePrefix: "always"`: every page URL has a locale and there is one URL per page and language.
   - Unprefixed URLs redirect (`307`) by cookie, then `Accept-Language`, then the default, keeping the query. Unsupported prefixes become paths of the detected locale.
   - `alternateLinks: false`: hreflang comes from metadata, which knows the trusted origin, not from `Link` headers.
   - The Proxy matcher skips `/api`, `/_next`, `/_vercel`, and dotted paths.
4. **Route structure.** `src/app/layout.tsx` passes children through; `src/app/[locale]/layout.tsx` owns `<html lang dir>`, the providers, and `generateStaticParams`. Outside `[locale]` live only API routes, metadata routes, `global-error.tsx`, and a root `not-found.tsx` in the default locale. `[locale]/[...rest]/page.tsx` sends unknown localized paths to the localized not-found page.
5. **Static rendering contract.** Every server page and layout under `[locale]` starts with `await resolveRequestLocale(params)`, which validates the locale and calls `setRequestLocale`; `generateMetadata` passes the locale explicitly (structure test). Translating loading boundaries must be Client Components (structure test). Route props use the explicit `LocaleParams` type instead of the generated `PageProps` / `LayoutProps` globals, keeping the [ADR-0015](./0015-layout-shells-and-shared-components.md) rule that lint passes before `next typegen` (structure test).
6. **No loading boundary above all localized pages.** The P2 root `loading.tsx` (moved to `[locale]/loading.tsx` while routes moved) is removed, so `notFound()` and server redirects keep their `404` and `307` status codes. Segments that stream slow data add their own `loading.tsx` and accept that `notFound()` and `redirect()` below it answer `200` (documented; structure test against `src/app/loading.tsx` and `src/app/[locale]/loading.tsx`).
7. **Not-found pages.** `[locale]/not-found.tsx` is a Client Component that reads the root `errors` namespace and renders its title as a `<title>` element, so it never reads request headers. The root `not-found.tsx` renders its own document in the default locale. Both are `noindex`.
8. **Messages.**
   - JSON catalogs per locale and namespace in `messages/`. English defines the keys and types every key, locale, and format through `AppConfig` augmentation.
   - Missing messages throw in development. In production the default-locale catalog is merged under the active one and the error code is logged.
   - `pnpm test:i18n` fails on any key or ICU-argument mismatch and requires plural `other` cases.
   - Server Components translate without sending messages to the browser. The locale layout serializes only `common` and `errors`; subtrees opt into more with `ClientMessagesProvider`.
   - Machine-readable values (codes, logs, identifiers) and product names are not translated.
9. **Navigation.** next-intl's `createNavigation` helpers (`Link`, `redirect`, `useRouter`, `usePathname`, `getPathname`) in features and localized routes; `localizeHref`/`localizeNavGroups`/`localizeBreadcrumbs` produce final hrefs for the locale-agnostic P5 layouts. Structure tests reject `next/link` and unlocalized router hooks there.
10. **Proxy composition.** `createLocaleProxy` runs the P8 cookie-presence pre-check only on localized URLs (after locale negotiation, so detection never decides access), redirects to the localized login with a localized `returnTo`, delegates to next-intl, and adds response headers. `sanitizeRedirectPath` also blocks localized forms of disallowed paths. Server guards remain the authorization boundary.
11. **Shared components stay locale-agnostic.** They keep English defaults and import no `next-intl` (the language switcher excepted); `src/i18n/labels.ts` builds their localized label props, and caller values win.
12. **Language switcher.** Replaces the locale of the current page, keeping dynamic segments, query, and fragment; native language names with `lang`; `aria-current`; busy state; focus restored to the new trigger after the remount; no `useSearchParams`.
13. **Formatting.** Named ICU formats in `src/i18n/formats.ts`, one explicit time zone (`UTC`) on the server and in the browser, date-only values formatted in UTC, and currency always passed with its ISO 4217 code.
14. **Localized validation without global state.** `createValidationErrorMap(t)` per parse (`zodResolver(schema, { error })`, `safeParse(input, { error })`), `createLocalizedValidators(t, locale)` around the P9 builders, localized file messages, and `createFieldErrorCodeMessages(t)` for backend codes. `z.config(` is banned by a structure test.
15. **`next-themes` script on browser mounts.** `ThemeProvider` passes `scriptProps={{ type: "text/plain" }}` only when it mounts in the browser (`useSyncExternalStore` returns the server snapshot during server rendering and hydration), so the server-rendered script still runs before first paint and React no longer warns about an inert script.
16. **SEO module.**
    - `src/lib/seo` is pure and locale-agnostic; only `*.server.ts` files read configuration (ESLint, fixtures). `src/i18n/seo.server.ts` composes it with locales and translations.
    - Absolute URLs come only from `NEXT_PUBLIC_APP_URL`'s origin; no request headers. Canonicals drop fragments, tracking parameters, and undeclared parameters.
    - `buildPageMetadata` / `buildLocalizedMetadata` return plain `Metadata`: canonical, hreflang with `x-default`, robots, Open Graph with `og:locale`, Twitter.
    - Sitemap from an explicit route allowlist with hreflang alternates, excluding `noindex`, API, and auth prefixes. robots.txt adds `Disallow: /api/` and the sitemap only when indexable.
    - Per-locale Open Graph image prerendered with the built-in font (no network fetches).
    - JSON-LD through one `JsonLd` component with script-safe serialization; `WebSite` when the URL is set, `Organization` only when configured (the template configures none), `BreadcrumbList` helpers.
17. **Indexing policy.** Indexable only with a production build, `DEPLOYMENT_ENV=production`, `SITE_INDEXING=index`, and an `https` `NEXT_PUBLIC_APP_URL`. Page metadata, robots.txt, and the sitemap apply it at build time; the Proxy adds `X-Robots-Tag: noindex, nofollow` at request time whenever the running deployment is not indexable. `.env.example` leaves all three empty (noindex).
18. **Playground.** Overlay routes moved under `[locale]` with localized links and auth redirects; every playground page is `noindex`; `/[locale]/showcase/i18n` demonstrates the APIs. Older showcases keep English demo content.

## Alternatives Considered

1. **`localePrefix: "as-needed"` (unprefixed default locale):** shorter default URLs, but two URLs for the same content during migration, prefix-dependent caching, and more redirect cases. `"always"` gives one URL per page and language.
2. **Domain-based routing:** out of scope for P10; the routing config can adopt next-intl `domains` later.
3. **Keeping `[locale]/loading.tsx`:** instant loading UI on client navigations, at the cost of soft 404s and client-side auth redirects for every route. Rejected because status codes matter for SEO and auth.
4. **A server `[locale]/not-found.tsx` with `generateMetadata`:** a server-rendered title, but it fails the static render for invalid locale segments. A route group isolating the catch-all from a loading boundary was also considered; it adds structure without fixing the error-shell behavior.
5. **`z.config({ localeError })` per request:** the simplest Zod API, but global state shared by concurrent requests.
6. **`next-seo`:** duplicates the Next.js Metadata API.
7. **Deriving URLs from the request `Host`:** works without configuration, but host headers are spoofable and preview hosts would leak into canonicals.
8. **Indexing by `NODE_ENV`:** indexes preview and staging deployments that run production builds.
9. **Translating shared components inside the components:** fewer props, but couples every UI component to `next-intl` and blocks using them without i18n.

## Consequences

- Generated applications are standard next-intl applications with no runtime dependency on Next Foundation packages.
- Unknown URLs answer `404` and protected pages answer `307`; the visible not-found text is rendered in the browser (Next.js error shell), and segments that add `loading.tsx` trade status codes below them for streaming.
- Localized pages prerender per locale; dynamic routes are dynamic only for their own reasons (session, cookies, `connection()`).
- `next-intl` sets the `NEXT_LOCALE` cookie on negotiated and visited locales.
- Coverage: 62 tests in `pnpm test:i18n` and 34 in `pnpm test:seo` (Node runner, real next-intl middleware and ICU formatter), new ESLint fixtures for `src/i18n` and `src/lib/seo` boundaries, and `pnpm validate:standalone` checks for redirects, localized rendering, 404s, noindex in both forms, and an indexable production build with a staging restart. All run in `pnpm check:architecture` and CI.
- Component interaction tests for the switcher and localized forms arrive with P13.

## Trade-offs

- Without JavaScript, not-found pages show an empty document (status `404` and `noindex` are still correct).
- The client not-found page needs the `errors` namespace in the root client messages.
- The `next-themes` workaround depends on its `scriptProps` option; revisit when `next-themes` handles browser mounts itself.
- The language switcher's focus restoration uses module state that lives for the browser tab; it is set only right before a switch and cleared by the next visible switcher.
- Both locales are LTR; a full RTL audit, translation management (TMS), CMS-driven routes, domain routing, analytics, Search Console, and sitemap partitioning are out of scope.
