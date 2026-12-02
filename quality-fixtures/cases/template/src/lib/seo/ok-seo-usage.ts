// expect: clean
import { resolveIndexingPolicy, robotsMetadata } from "@/lib/seo/indexing";
import { canonicalUrl } from "@/lib/seo/urls";

export function previewRobots() {
  const policy = resolveIndexingPolicy({
    nodeEnv: "production",
    deploymentEnv: "preview",
    siteIndexing: "index",
    siteUrl: "https://example.com",
  });
  return { robots: robotsMetadata(policy), canonical: canonicalUrl("https://example.com", "/") };
}
