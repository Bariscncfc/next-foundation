# SEO

How generated applications produce metadata, canonical and hreflang links, robots directives, the sitemap, Open Graph images, and structured data (P10). Decisions and trade-offs: [ADR-0020](../adr/0020-internationalization-and-seo-architecture.md). Localized routing: [Internationalization Guide](./i18n.md).

| Area | Location |
| :--- | :--- |
| Site identity and trusted origin | `src/config/site.ts`, `NEXT_PUBLIC_APP_URL` |
| Indexing policy | `src/lib/seo/indexing.ts` (pure), `src/lib/seo/indexing.server.ts` (reads env) |
| URLs and canonicals | `src/lib/seo/urls.ts` |
| Metadata builder | `src/lib/seo/metadata.ts` |
| Sitemap builder | `src/lib/seo/sitemap.ts` |
| Structured data | `src/lib/seo/structured-data.ts`, `src/components/shared/json-ld.tsx` |
| Localized composition (hreflang, `og:locale`, localized sitemap) | `src/i18n/seo.server.ts` |
| Routes | `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/[locale]/opengraph-image.tsx` |
| `X-Robots-Tag` | `src/proxy.ts` |

`src/lib/seo` is locale-agnostic: it imports no `next-intl` and, outside `*.server.ts`, no server configuration (ESLint, with fixtures). Applications without i18n call it directly; `src/i18n/seo.server.ts` composes it with locales and translations. Everything returns plain Next.js `Metadata` and `MetadataRoute` objects; there is no `next-seo` or other SEO framework.

---

## 1. Site configuration and trusted URLs

- `siteConfig` holds the site name, default description, title template, Open Graph image size, and the optional `organization`.
- `siteConfig.url` is the **origin** of `NEXT_PUBLIC_APP_URL` (scheme and host). Every absolute URL (canonical, hreflang, sitemap, Open Graph, JSON-LD) is built from it, never from the request's `Host` or `X-Forwarded-*` headers (structure test).
- Without `NEXT_PUBLIC_APP_URL`, pages render no canonical, hreflang, `og:url`, sitemap URLs, or JSON-LD, and the site is never indexable.
- `metadataBase` is set from `siteConfig.url` only. When the variable is unset, Next.js resolves the Open Graph image against `http://localhost:<port>` and logs a warning: set `NEXT_PUBLIC_APP_URL` in every deployed environment, previews included.
- URL policy: no trailing slash (the root stays `/`), fragments dropped, query parameters dropped unless the page declares them meaningful, tracking parameters (`utm_*`, `gclid`, `fbclid`, `ref`, …) never kept.

## 2. Indexing policy

Indexing is an explicit deployment decision. A deployment is indexable only when **all** of these hold:

| Input | Required value |
| :--- | :--- |
| `NODE_ENV` | `production` (a production build) |
| `DEPLOYMENT_ENV` | `production` |
| `SITE_INDEXING` | `index` |
| `NEXT_PUBLIC_APP_URL` | set, `https:` |

Anything else (development, `preview`, `staging`, a missing variable, an `http:` URL) is `noindex`. `NODE_ENV=production` alone never makes a site indexable, because preview and staging deployments run production builds too.

The policy is applied in four places:

- **Page metadata:** the locale layout sets `robots` for every page; `buildLocalizedMetadata` sets it per page. Indexable pages state `index, follow` explicitly so a parent `noindex` cannot leak into them.
- **`X-Robots-Tag: noindex, nofollow`:** added by the Proxy to every response it handles (pages, locale redirects, auth redirects) when the **running** deployment is not indexable. Paths the Proxy skips (`/api`, files, metadata routes) do not get it; not-found pages still carry the `noindex` meta tag. Pages, robots.txt, and the sitemap are generated at build time; the Proxy reads the environment at request time. A production build started with `DEPLOYMENT_ENV=staging` is therefore never indexed, even though its prerendered pages say `index` (verified by `pnpm validate:standalone`).
- **robots.txt:** always allows crawling (crawlers must fetch a page to see its `noindex`). When indexable it also disallows `/api/` and lists the sitemap.
- **Sitemap:** empty when not indexable.

robots.txt and `noindex` are crawler directives, not access control. Private routes still need authentication.

## 3. Page metadata

Localized pages:

```tsx
export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "pricing" });
  return buildLocalizedMetadata({ locale, pathname: "/pricing", title: t("title"), description: t("description") });
}
```

`buildLocalizedMetadata` produces:

- a self-referencing canonical (`https://example.com/tr/pricing`);
- hreflang alternates for every locale the page exists in (`availableLocales`, default all) plus `x-default` (the unprefixed path, which redirects by language);
- `robots` from the indexing policy;
- Open Graph (`og:type`, `og:site_name`, `og:title`, `og:description`, `og:url`, `og:locale`, `og:locale:alternate`) and a `summary_large_image` Twitter card.

Options:

- `noindex: true` for private, utility, and playground pages: `noindex, nofollow` and no hreflang alternates.
- `canonical: { searchParams, meaningfulParams: ["page"] }` when a parameter selects different content (pagination). Only listed parameters survive, sorted for one stable URL.
- `images` for explicit sharing images; otherwise the segment's `opengraph-image` file is used.
- `openGraphType: "article"`.

Applications without i18n call `buildPageMetadata` from `src/lib/seo/metadata.ts` with the same fields. The result is a plain `Metadata` object: spread and extend it as needed.

Titles use the layout's template (`%s | Next Foundation`). Pages without their own title keep the site name.

## 4. Sitemap and robots

`src/app/sitemap.ts` lists public routes as locale-independent paths:

```ts
const routes: readonly SitemapRoute[] = [{ path: "/" }, { path: "/pricing" }];
```

- Every locale and its hreflang alternates (including `x-default`) are generated. Use `locales` on a route that exists in some locales only.
- Routes are an explicit allowlist; nothing is discovered. `noindex` routes are skipped, and `/api`, `/login`, `/logout`, `/sign-in`, `/sign-out`, and `/account` prefixes are rejected as a second line of defense.
- Set `lastModified` only from real data (for example a CMS `updatedAt`), never from build time.
- For data-driven routes, load them in `sitemap()` (a `SitemapRouteProvider`). Sitemap partitioning (`generateSitemaps`) is not part of P10.

## 5. Open Graph image

`src/app/[locale]/opengraph-image.tsx` renders a 1200×630 PNG per locale at build time with `next/og` and the built-in font only, so builds make no network font requests. It shows the site name, avoiding glyph coverage issues for translated text. Replace it with brand artwork or a static `opengraph-image.png`.

## 6. Structured data

Render JSON-LD with the `JsonLd` Server Component:

```tsx
{webSite ? <JsonLd data={webSite} /> : null}
```

- `serializeJsonLd` escapes `<`, `>`, `&`, U+2028, and U+2029, so no value (including user-supplied text) can close the script element. The output parses back to the same data (tested). `JsonLd` is the only component allowed to use `dangerouslySetInnerHTML` (structure test).
- `buildWebSiteJsonLd` / `buildLocalizedWebSiteJsonLd`: rendered on the home page when `siteConfig.url` is set. No `SearchAction`: the template has no site search.
- `buildOrganizationJsonLd`: rendered only when `siteConfig.organization` is configured. The template ships `organization: undefined`; add only real information (name, URL, logo, official profiles).
- `buildBreadcrumbListJsonLd` / `buildLocalizedBreadcrumbJsonLd`: from the same public trail the page renders. Never pass private routes.
- Types come from `schema-dts` (a dev dependency, imported with `import type` only, so it adds nothing to the bundle).

Structured data must describe what the page shows. Valid markup makes a page eligible for rich results; it does not guarantee them.

## 7. Playground

Every playground route is `noindex` (structure test), and none of them is in the sitemap. `/<locale>/showcase/i18n` prints the metadata helper output for a sample page.

## 8. Testing

| Command | Covers |
| :--- | :--- |
| `pnpm test:seo` | Absolute and canonical URLs (tracking and meaningful parameters, rejected external paths), the indexing matrix, robots metadata, `buildPageMetadata` and hreflang alternates, JSON-LD escaping and round-trip, breadcrumbs, the sitemap (alternates, exclusions, empty when not indexable), and structure rules (type-only `schema-dts`, no `next-seo`, trusted origin only, no request headers, single `dangerouslySetInnerHTML`, no invented organization data, empty env defaults, OG image without fetches, playground `noindex`). |

`pnpm validate:standalone` also builds the template twice against a production server: once without indexing variables (noindex meta and header, robots without sitemap, empty sitemap) and once with `NEXT_PUBLIC_APP_URL=https://www.example.com`, `DEPLOYMENT_ENV=production`, and `SITE_INDEXING=index` (canonical, hreflang, Open Graph, WebSite JSON-LD, sitemap alternates, OG PNG, no `X-Robots-Tag`), and then starts that build with `DEPLOYMENT_ENV=staging` to confirm the header returns.

## 9. Out of scope

Search Console integration, analytics, sitemap partitioning, CMS-driven routes, and advanced caching of metadata are not part of P10.
