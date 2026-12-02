import { notFound } from "next/navigation";

import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

// Unknown paths inside a locale (`/tr/unknown`) render the localized `[locale]/not-found.tsx`
// instead of the root fallback. More specific routes always match before this catch-all.
export default async function CatchAllPage({
  params,
}: {
  params: LocaleParams<{ rest: string[] }>;
}) {
  await resolveRequestLocale(params);
  notFound();
}
