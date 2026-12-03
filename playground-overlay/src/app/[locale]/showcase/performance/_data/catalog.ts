import "server-only";

import { z } from "zod";

import { serverApi } from "@/lib/api/server";
import { cachePolicy } from "@/lib/cache/policies";
import { defineCacheTags } from "@/lib/cache/tags";

export const catalogTags = defineCacheTags("catalog");

const catalogSchema = z.object({
  locale: z.string(),
  backendCall: z.number(),
  generatedAt: z.string(),
  items: z.array(z.object({ id: z.number(), name: z.string() })),
});

export type Catalog = z.infer<typeof catalogSchema>;

/**
 * Public data: identical for every visitor of a locale. The locale is part of the URL, so each
 * locale has its own cache entry, and the locale tag lets one locale be revalidated alone.
 */
export function getCatalog(locale: string): Promise<Catalog> {
  return serverApi.get("/catalog", {
    query: { locale },
    schema: catalogSchema,
    ...cachePolicy.public({
      revalidate: "hours",
      tags: [catalogTags.all(), catalogTags.scoped({ locale })],
    }),
  });
}

/** The same endpoint read as personalized data: never stored, every render reaches the backend. */
export function getUncachedCatalog(locale: string): Promise<Catalog> {
  return serverApi.get("/catalog", {
    query: { locale, view: "personal" },
    schema: catalogSchema,
    ...cachePolicy.noStore(),
  });
}
