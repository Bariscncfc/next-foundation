"use client";

import { usePathname } from "next/navigation";

import { applySearchParamUpdates, buildHref, type SearchParamUpdates } from "@/utils/search-params";

export interface SearchParamUpdateOptions {
  /**
   * `"push"` adds a history entry (page changes, tab switches, anything the Back button should
   * undo). `"replace"` rewrites the current one (typing in a search box). Default `"push"`.
   */
  readonly history?: "push" | "replace";
}

/**
 * Returns a function that changes URL search parameters and keeps all others. It uses the native
 * History API, which Next.js integrates with `useSearchParams` and `usePathname` and with
 * Back/Forward, so a client-driven view (filters read by Client Components with `useSearchParams`)
 * updates without a server round trip. For a view whose Server Component reads `searchParams`,
 * navigate with `router.push` or `<Link>` instead so the server re-renders.
 *
 * Nothing happens when the update would not change the URL. `useSearchParams` needs a Suspense
 * boundary in statically rendered routes.
 */
export function useSearchParamUpdates() {
  const pathname = usePathname();

  return function updateSearchParams(
    updates: SearchParamUpdates,
    { history = "push" }: SearchParamUpdateOptions = {},
  ) {
    const current = new URLSearchParams(window.location.search);
    const next = applySearchParamUpdates(current, updates);
    if (next.toString() === current.toString()) return;
    const href = buildHref(pathname, next);
    if (history === "replace") window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
  };
}
