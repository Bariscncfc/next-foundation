import "server-only";

import { serverEnv } from "@/config/env.server";
import { siteConfig } from "@/config/site";

import { type IndexingPolicy, resolveIndexingPolicy } from "./indexing";

/**
 * The indexing policy of this deployment. Static pages, robots.txt, and the sitemap evaluate it at
 * build time; the Proxy evaluates it on every request and adds `X-Robots-Tag: noindex` whenever the
 * running deployment is not indexable. A production build started with staging variables is
 * therefore never indexed, even though its prerendered pages say `index`.
 */
export function getIndexingPolicy(): IndexingPolicy {
  return resolveIndexingPolicy({
    nodeEnv: serverEnv.NODE_ENV,
    deploymentEnv: serverEnv.DEPLOYMENT_ENV,
    siteIndexing: serverEnv.SITE_INDEXING,
    siteUrl: siteConfig.url,
  });
}
