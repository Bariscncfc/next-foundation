import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";
import { getIndexingPolicy } from "@/lib/seo/indexing.server";
import { absoluteUrl } from "@/lib/seo/urls";

// Generated at build time from the build's environment. A deployment that is not indexable still
// allows crawling: crawlers must be able to fetch pages to see their `noindex` (the meta tag and the
// Proxy's `X-Robots-Tag` header). robots.txt is public and is not access control.
export default function robots(): MetadataRoute.Robots {
  const policy = getIndexingPolicy();
  if (!policy.indexable || siteConfig.url === undefined) {
    return { rules: { userAgent: "*", allow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/"] },
    sitemap: absoluteUrl(siteConfig.url, "/sitemap.xml"),
  };
}
