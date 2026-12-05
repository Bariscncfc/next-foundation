import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";
import { getIndexingPolicy } from "@/lib/seo/indexing.server";
import { buildSitemap, type SitemapRoute } from "@/lib/seo/sitemap";

// Public, indexable pages only. Never list private, authentication, API, or playground routes.
// Set `lastModified` only from real data (for example a CMS `updatedAt`). The sitemap is empty
// when the deployment is not indexable. Localized entries are staged by `sitemap.localized.ts`
// when the `i18n` module is selected.
const routes: readonly SitemapRoute[] = [{ path: "/" }];

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemap(routes, {
    siteUrl: siteConfig.url,
    indexing: getIndexingPolicy(),
  });
}
