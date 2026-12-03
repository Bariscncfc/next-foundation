import "server-only";

import { revalidatePath, revalidateTag, updateTag } from "next/cache";

import { assertCacheTag } from "./tags.ts";

export interface RevalidateTagsOptions {
  /**
   * `false` (default): stale-while-revalidate. The next request still gets the cached value while
   * a fresh one is fetched in the background. `true`: the entries expire now and the next request
   * waits for fresh data (for example a webhook announcing a correction that must not be served).
   */
  readonly immediate?: boolean;
}

function uniqueTags(tags: readonly string[]): string[] {
  const unique = [...new Set(tags)];
  unique.forEach(assertCacheTag);
  return unique;
}

/**
 * Revalidates tagged cache entries. For Route Handlers (webhooks from a CMS or backend) and Server
 * Actions. Throws on an invalid tag instead of silently revalidating nothing.
 */
export function revalidateCacheTags(
  tags: readonly string[],
  { immediate = false }: RevalidateTagsOptions = {},
): void {
  for (const tag of uniqueTags(tags)) revalidateTag(tag, immediate ? { expire: 0 } : "max");
}

/**
 * Expires tagged entries and makes the current Server Action read fresh data: the user who made a
 * change sees it on the response to their own action (read-your-own-writes). Server Actions only;
 * Next.js throws when it is called anywhere else.
 */
export function expireCacheTagsForAction(tags: readonly string[]): void {
  for (const tag of uniqueTags(tags)) updateTag(tag);
}

/**
 * Revalidates the cached output of one concrete path (`/en/products`) or of every path of a route
 * (`/[locale]/products/[id]` with `type: "page"`). For localized pages use
 * `revalidateLocalizedPath` from `@/i18n/cache.server`, which covers every locale.
 */
export function revalidateRoutePath(pathname: string, type?: "layout" | "page"): void {
  if (!pathname.startsWith("/") || pathname.startsWith("//") || /[?#\\]/.test(pathname)) {
    throw new TypeError(
      `Invalid path "${pathname}": pass an absolute pathname without query or hash.`,
    );
  }
  if (/\[[^\]]+\]/.test(pathname) && type === undefined) {
    throw new TypeError(`"${pathname}" is a route pattern: pass type "page" or "layout".`);
  }
  if (type === undefined) revalidatePath(pathname);
  else revalidatePath(pathname, type);
}
