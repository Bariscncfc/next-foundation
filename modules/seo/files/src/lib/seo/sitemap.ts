// Sitemap entries from an explicit allowlist of public routes. Nothing is discovered automatically,
// so private, playground, and API routes are excluded by construction; the prefix denylist below is
// a second line of defense against an accidental entry.
import type { MetadataRoute } from "next";

import { normalizePathname } from "@/utils/navigation";

import type { IndexingPolicy } from "./indexing";
import { absoluteUrl, isInternalPath } from "./urls";

export interface SitemapRoute {
  /** Locale-independent path (`/`, `/pricing`, `/blog/hello-world`). */
  readonly path: string;
  /** Only when the real modification time is known (for example a CMS `updatedAt`). */
  readonly lastModified?: Date | string;
  readonly changeFrequency?: MetadataRoute.Sitemap[number]["changeFrequency"];
  readonly priority?: number;
  /** A `noindex` page is never listed. */
  readonly noindex?: boolean;
  /** Locales this route exists in. Defaults to every locale of `localization`. */
  readonly locales?: readonly string[];
}

/** Supplies routes from a data source (database, CMS). Called once per sitemap request or build. */
export type SitemapRouteProvider = () => Promise<readonly SitemapRoute[]> | readonly SitemapRoute[];

export interface SitemapLocalization {
  readonly locales: readonly string[];
  /** The localized path of a route (`("/pricing", "tr")` gives `/tr/pricing`). */
  readonly localizePath: (path: string, locale: string) => string;
  /** hreflang code for a locale. Defaults to the locale itself. */
  readonly hreflang?: (locale: string) => string;
  /** Path used for `x-default`, usually the unprefixed path that redirects by language. */
  readonly xDefaultPath?: (path: string) => string;
}

export interface SitemapOptions {
  readonly siteUrl: string | undefined;
  readonly indexing: IndexingPolicy;
  readonly localization?: SitemapLocalization;
  /** Path prefixes that are never listed. Defaults to API and authentication routes. */
  readonly excludedPrefixes?: readonly string[];
}

export const DEFAULT_SITEMAP_EXCLUDED_PREFIXES: readonly string[] = [
  "/api",
  "/login",
  "/logout",
  "/signin",
  "/sign-in",
  "/signout",
  "/sign-out",
  "/account",
];

function isExcluded(path: string, prefixes: readonly string[]): boolean {
  const target = normalizePathname(path);
  return prefixes.some((prefix) => {
    const blocked = normalizePathname(prefix);
    return blocked !== "/" && (target === blocked || target.startsWith(`${blocked}/`));
  });
}

/**
 * Builds sitemap entries. Returns no entries when the deployment is not indexable or the site URL is
 * missing, so preview and staging deployments never advertise URLs.
 */
export function buildSitemap(
  routes: readonly SitemapRoute[],
  options: SitemapOptions,
): MetadataRoute.Sitemap {
  const { siteUrl, localization } = options;
  if (siteUrl === undefined || !options.indexing.indexable) return [];
  const excluded = options.excludedPrefixes ?? DEFAULT_SITEMAP_EXCLUDED_PREFIXES;
  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];

  const push = (entry: MetadataRoute.Sitemap[number]) => {
    if (seen.has(entry.url)) return;
    seen.add(entry.url);
    entries.push(entry);
  };

  for (const route of routes) {
    if (route.noindex === true || !isInternalPath(route.path) || isExcluded(route.path, excluded)) {
      continue;
    }
    const shared = {
      ...(route.lastModified === undefined ? {} : { lastModified: route.lastModified }),
      ...(route.changeFrequency === undefined ? {} : { changeFrequency: route.changeFrequency }),
      ...(route.priority === undefined ? {} : { priority: route.priority }),
    };

    if (localization === undefined) {
      push({ url: absoluteUrl(siteUrl, route.path), ...shared });
      continue;
    }

    const routeLocales = (route.locales ?? localization.locales).filter((locale) =>
      localization.locales.includes(locale),
    );
    const hreflang = localization.hreflang ?? ((locale: string) => locale);
    const languages: Record<string, string> = Object.fromEntries(
      routeLocales.map((locale) => [
        hreflang(locale),
        absoluteUrl(siteUrl, localization.localizePath(route.path, locale)),
      ]),
    );
    if (localization.xDefaultPath !== undefined && routeLocales.length > 1) {
      languages["x-default"] = absoluteUrl(siteUrl, localization.xDefaultPath(route.path));
    }
    for (const locale of routeLocales) {
      push({
        url: absoluteUrl(siteUrl, localization.localizePath(route.path, locale)),
        ...shared,
        ...(routeLocales.length > 1 ? { alternates: { languages } } : {}),
      });
    }
  }
  return entries;
}
