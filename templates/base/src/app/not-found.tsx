import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { defaultLocale, getLocaleDirection } from "@/i18n/config";

import "@/styles/globals.css";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// Rendered for requests outside every locale (for example `/unknown.txt`, which the Proxy skips),
// so it has no locale context: it renders its own document in the default locale. Not-found pages
// inside a locale use `[locale]/not-found.tsx`. The title is an element because Next.js skips this
// file's metadata when the locale layout rejects the segment.
export default async function GlobalNotFound() {
  const t = await getTranslations({ locale: defaultLocale, namespace: "errors.notFound" });

  return (
    <html lang={defaultLocale} dir={getLocaleDirection(defaultLocale)}>
      <body className="min-h-dvh">
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
          <title>{t("title")}</title>
          <p className="text-sm font-semibold tracking-widest text-muted-foreground uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("description")}</p>
          {/* Unlocalized on purpose: the Proxy redirects `/` to the visitor's locale. */}
          <Link
            href="/"
            className="rounded-md font-medium underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            {t("backHome")}
          </Link>
        </main>
      </body>
    </html>
  );
}
