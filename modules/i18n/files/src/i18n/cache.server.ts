import "server-only";

import { revalidateRoutePath } from "@/lib/cache/revalidate.server";

import { localizePathnameForAllLocales } from "./paths";

/**
 * Revalidates a page in every locale: `/products` revalidates `/en/products` and `/tr/products`.
 * Revalidating only the current locale would keep serving the old content in the others.
 *
 * Pass the pathname without a locale prefix (a prefix is replaced, not duplicated). For every page
 * of a dynamic route use `revalidateRoutePath("/[locale]/products/[id]", "page")` instead.
 */
export function revalidateLocalizedPath(pathname: string, type?: "layout" | "page"): void {
  if (/[?#]/.test(pathname)) {
    throw new TypeError(`Invalid path "${pathname}": pass a pathname without query or hash.`);
  }
  for (const localized of localizePathnameForAllLocales(pathname)) {
    revalidateRoutePath(localized, type);
  }
}
