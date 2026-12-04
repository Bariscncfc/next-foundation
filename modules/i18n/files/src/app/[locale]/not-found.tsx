"use client";

import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";

// Rendered by `notFound()` inside a locale, including unknown paths (`[...rest]/page.tsx`), so the
// page, its title, and the home link use the current locale.
//
// A Client Component on purpose: Next.js also resolves this file for requests whose `[locale]`
// segment is invalid (for example `/unknown.txt`), before any locale is set, so server translations
// here would read request headers and fail the static render. The `errors` namespace is part of the
// root client messages. Next.js adds `noindex` to every not-found response.
export default function NotFound() {
  const t = useTranslations("errors.notFound");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
      <title>{t("title")}</title>
      <p className="text-sm font-semibold tracking-widest text-muted-foreground uppercase">
        {t("eyebrow")}
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-muted-foreground">{t("description")}</p>
      <Link
        href="/"
        className="rounded-md font-medium underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        {t("backHome")}
      </Link>
    </main>
  );
}
