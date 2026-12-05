import type { MetadataRoute } from "next";

import { buildLocalizedSitemap } from "@/i18n/seo.server";
import type { SitemapRoute } from "@/lib/seo/sitemap";

// Public, indexable pages only, as locale-independent paths; every locale and the hreflang
// alternates are added automatically. Never list private, authentication, API, or playground
// routes. Set `lastModified` only from real data (for example a CMS `updatedAt`). The sitemap is
// empty when the deployment is not indexable.
const routes: readonly SitemapRoute[] = [{ path: "/" }];

export default function sitemap(): MetadataRoute.Sitemap {
  return buildLocalizedSitemap(routes);
}
