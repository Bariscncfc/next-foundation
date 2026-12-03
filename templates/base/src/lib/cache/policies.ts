// Server data cache policies for the P6 HTTP client (`serverApi` and clients built on it).
//
// Every server data function picks exactly one policy and spreads it into the request options:
//
//   serverApi.get("/products", { schema, ...cachePolicy.public({ revalidate: "hours", tags }) });
//   serverApi.get("/me/orders", { schema, headers, ...cachePolicy.noStore() });
//
// `public` responses go to the Next.js Data Cache, which every user, tenant, and locale shares.
// Use it only when the response is identical for everyone who sends the same request; put any
// tenant or locale the backend varies by into the URL (or a header), because the cache key is the
// request, not the tag. Anything personalized uses `noStore`. The HTTP client independently refuses
// to cache a request that carries `Authorization` or `Cookie` headers.
//
// Environment-neutral on purpose (no Next.js import): browsers ignore these options.
import type { FetchPassthroughOptions } from "@/lib/api/types";

import { normalizeCacheTags } from "./tags.ts";

/**
 * Revalidation windows in seconds, named and sized like Next.js's built-in `cacheLife` profiles,
 * so a policy maps 1:1 onto `"use cache"` + `cacheLife()` if Cache Components is adopted later.
 */
export const cacheLifetimes = Object.freeze({
  seconds: 1,
  minutes: 60,
  hours: 3_600,
  days: 86_400,
  weeks: 604_800,
  max: 2_592_000,
});

export type CacheLifetime = keyof typeof cacheLifetimes;

/** The subset of request options a policy controls. */
export type CacheRequestOptions = Pick<FetchPassthroughOptions, "cache" | "next">;

export interface PublicCacheOptions {
  /**
   * How long a cached response may be served before it is refreshed in the background: a lifetime
   * name, a whole number of seconds, or `false` to keep it until a tag or path is revalidated.
   */
  readonly revalidate: CacheLifetime | number | false;
  /** Tags for on-demand revalidation. Build them with `defineCacheTags` / `cacheTag`. */
  readonly tags?: readonly string[];
}

function resolveRevalidate(revalidate: PublicCacheOptions["revalidate"]): number | false {
  if (revalidate === false) return false;
  if (typeof revalidate === "string") {
    if (!Object.hasOwn(cacheLifetimes, revalidate)) {
      throw new TypeError(`Unknown cache lifetime "${revalidate}".`);
    }
    return cacheLifetimes[revalidate];
  }
  if (!Number.isInteger(revalidate) || revalidate <= 0) {
    throw new TypeError("revalidate must be a lifetime name, a positive whole number, or false.");
  }
  return revalidate;
}

const NO_STORE: CacheRequestOptions = Object.freeze({
  cache: "no-store",
  next: Object.freeze({ revalidate: 0 }),
});

export const cachePolicy = Object.freeze({
  /**
   * Shared, time- and/or tag-revalidated caching for responses that are identical for every
   * visitor (catalogs, CMS content, reference data).
   */
  public({ revalidate, tags = [] }: PublicCacheOptions): CacheRequestOptions {
    const seconds = resolveRevalidate(revalidate);
    const normalizedTags = normalizeCacheTags(tags);
    return Object.freeze({
      // Explicit opt-in (Next.js does not cache `fetch` by default) that also replaces a client's
      // `cache` default, so the policy alone decides how the request is cached.
      cache: "force-cache",
      next: Object.freeze({
        revalidate: seconds,
        ...(normalizedTags.length > 0 ? { tags: normalizedTags } : {}),
      }),
    });
  },

  /** Never stored: personalized, credentialed, or always-fresh data. */
  noStore(): CacheRequestOptions {
    // `revalidate: 0` also replaces an inherited `next` default instead of conflicting with it.
    return NO_STORE;
  },
});
