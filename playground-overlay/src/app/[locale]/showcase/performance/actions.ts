"use server";

import { revalidateLocalizedPath } from "@/i18n/cache.server";
import { isLocale } from "@/i18n/config";
import { expireCacheTagsForAction, revalidateCacheTags } from "@/lib/cache/revalidate.server";

import { catalogTags } from "./_data/catalog";

/** Stale-while-revalidate for one locale: the next request still sees the old entry once. */
export async function revalidateCatalogLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  revalidateCacheTags([catalogTags.scoped({ locale })]);
}

/** Read-your-own-writes: every locale's entry expires and this action's response is fresh. */
export async function expireCatalog(): Promise<void> {
  expireCacheTagsForAction([catalogTags.all()]);
}

/** Path-based: the ISR overview page is regenerated in every locale. */
export async function revalidateOverviewPage(): Promise<void> {
  revalidateLocalizedPath("/showcase/performance");
}
