import "server-only";

// Bridge between the i18n and SEO modules: localized paths, hreflang alternates, and Open Graph
// locales on top of the locale-independent helpers in `src/lib/seo`. Applications without i18n call
// `src/lib/seo` directly; applications without SEO delete this file.
import type { Metadata, MetadataRoute } from "next";
import { getTranslations } from "next-intl/server";
import type { BreadcrumbList, WebSite, WithContext } from "schema-dts";

import { siteConfig } from "@/config/site";
import { getIndexingPolicy } from "@/lib/seo/indexing.server";
import { buildPageMetadata, type SocialImage } from "@/lib/seo/metadata";
import { buildSitemap, type SitemapRoute } from "@/lib/seo/sitemap";
import {
  type BreadcrumbJsonLdItem,
  buildBreadcrumbListJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/seo/structured-data";
import { absoluteUrl, type CanonicalUrlOptions } from "@/lib/seo/urls";

import { defaultLocale, isLocale, type Locale, localeDefinitions, locales } from "./config";
import { localizePathname } from "./paths";

/**
 * hreflang alternates for a page that exists in `available` locales: one entry per locale plus
 * `x-default`, which points at the unprefixed path (the Proxy redirects it by language). A page
 * that exists in one locale only, or not in the default locale, gets no `x-default`.
 */
export function getLanguageAlternates(
  pathname: string,
  available: readonly Locale[] = locales,
): Record<string, string> | undefined {
  if (available.length < 2) return undefined;
  const languages: Record<string, string> = Object.fromEntries(
    available.map((locale) => [locale, localizePathname(pathname, locale)]),
  );
  if (available.includes(defaultLocale)) languages["x-default"] = pathname;
  return languages;
}

export interface LocalizedMetadataInput {
  readonly locale: Locale;
  /** Locale-independent path of the page (`/`, `/products/42`). */
  readonly pathname: string;
  readonly title?: string;
  /** Defaults to the localized `metadata.siteDescription`. */
  readonly description?: string;
  /** Private, utility, or playground page: `noindex` and no hreflang alternates. */
  readonly noindex?: boolean;
  /** Locales this page really exists in. Defaults to every locale. */
  readonly availableLocales?: readonly Locale[];
  readonly images?: readonly SocialImage[];
  readonly canonical?: CanonicalUrlOptions;
  readonly openGraphType?: "website" | "article";
}

/** Metadata for a localized page: canonical, hreflang, robots, Open Graph, and Twitter. */
export async function buildLocalizedMetadata(input: LocalizedMetadataInput): Promise<Metadata> {
  const t = await getTranslations({ locale: input.locale, namespace: "metadata" });
  const available = (input.availableLocales ?? locales).filter((locale) => isLocale(locale));
  return buildPageMetadata({
    title: input.title,
    description: input.description ?? t("siteDescription"),
    path: localizePathname(input.pathname, input.locale),
    siteName: siteConfig.name,
    siteUrl: siteConfig.url,
    indexing: getIndexingPolicy(),
    noindex: input.noindex,
    languages: getLanguageAlternates(input.pathname, available),
    openGraphLocale: localeDefinitions[input.locale].openGraphLocale,
    openGraphAlternateLocales: available
      .filter((locale) => locale !== input.locale)
      .map((locale) => localeDefinitions[locale].openGraphLocale),
    openGraphType: input.openGraphType,
    images: input.images,
    canonical: input.canonical,
  });
}

/** Sitemap entries for locale-independent public routes, with hreflang alternates. */
export function buildLocalizedSitemap(routes: readonly SitemapRoute[]): MetadataRoute.Sitemap {
  return buildSitemap(routes, {
    siteUrl: siteConfig.url,
    indexing: getIndexingPolicy(),
    localization: {
      locales,
      localizePath: (path, locale) =>
        localizePathname(path, isLocale(locale) ? locale : defaultLocale),
      xDefaultPath: (path) => path,
    },
  });
}

/** `WebSite` JSON-LD for the localized home page, or `undefined` without a site URL. */
export async function buildLocalizedWebSiteJsonLd(
  locale: Locale,
): Promise<WithContext<WebSite> | undefined> {
  if (siteConfig.url === undefined) return undefined;
  const t = await getTranslations({ locale, namespace: "metadata" });
  return buildWebSiteJsonLd({
    name: siteConfig.name,
    url: absoluteUrl(siteConfig.url, localizePathname("/", locale)),
    description: t("siteDescription"),
    inLanguage: locale,
  });
}

/**
 * `BreadcrumbList` JSON-LD from the same public trail the page renders (locale-independent paths,
 * localized labels), or `undefined` without a site URL. Never pass private routes.
 */
export function buildLocalizedBreadcrumbJsonLd(
  locale: Locale,
  items: readonly BreadcrumbJsonLdItem[],
): WithContext<BreadcrumbList> | undefined {
  if (siteConfig.url === undefined) return undefined;
  return buildBreadcrumbListJsonLd(
    siteConfig.url,
    items.map((item) =>
      item.path === undefined ? item : { ...item, path: localizePathname(item.path, locale) },
    ),
  );
}
