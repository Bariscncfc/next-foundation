// Search engine indexing policy. Indexing is an explicit deployment decision: every input must agree,
// and anything missing or ambiguous means "noindex". `NODE_ENV` alone never makes a site indexable
// (preview and staging deployments run production builds too).
//
// robots.txt and noindex are crawler directives, not access control: private routes still need
// authentication.
import type { Metadata } from "next";

export type DeploymentEnvironment = "development" | "preview" | "staging" | "production";

export interface IndexingInput {
  readonly nodeEnv: string | undefined;
  readonly deploymentEnv: DeploymentEnvironment | undefined;
  readonly siteIndexing: "index" | "noindex" | undefined;
  /** The trusted canonical origin (`NEXT_PUBLIC_APP_URL`). */
  readonly siteUrl: string | undefined;
}

export type NoIndexReason =
  | "not-production-build"
  | "non-production-deployment"
  | "indexing-not-enabled"
  | "missing-site-url"
  | "insecure-site-url";

export type IndexingPolicy =
  { readonly indexable: true } | { readonly indexable: false; readonly reason: NoIndexReason };

export function resolveIndexingPolicy(input: IndexingInput): IndexingPolicy {
  if (input.nodeEnv !== "production") return { indexable: false, reason: "not-production-build" };
  if (input.deploymentEnv !== "production") {
    return { indexable: false, reason: "non-production-deployment" };
  }
  if (input.siteIndexing !== "index") return { indexable: false, reason: "indexing-not-enabled" };
  if (input.siteUrl === undefined) return { indexable: false, reason: "missing-site-url" };
  if (new URL(input.siteUrl).protocol !== "https:") {
    return { indexable: false, reason: "insecure-site-url" };
  }
  return { indexable: true };
}

/** `X-Robots-Tag` value for responses that must never be indexed. */
export const NOINDEX_HEADER_VALUE = "noindex, nofollow";

const NOINDEX_ROBOTS = { index: false, follow: false } as const;

/**
 * The `robots` metadata for a page: `noindex` when the deployment is not indexable or the page opts
 * out (private, utility, and playground pages). Indexable pages state it explicitly so a parent
 * layout's `noindex` cannot leak into them by accident.
 */
export function robotsMetadata(
  policy: IndexingPolicy,
  page: { readonly noindex?: boolean } = {},
): NonNullable<Metadata["robots"]> {
  if (!policy.indexable || page.noindex === true) return NOINDEX_ROBOTS;
  return { index: true, follow: true };
}
