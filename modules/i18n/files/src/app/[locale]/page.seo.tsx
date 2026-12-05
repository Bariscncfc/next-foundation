import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { JsonLd } from "@/components/shared/json-ld";
import { serverEnv } from "@/config/env.server";
import { siteConfig } from "@/config/site";
import { isLocale } from "@/i18n/config";
import { buildLocalizedMetadata, buildLocalizedWebSiteJsonLd } from "@/i18n/seo.server";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { buildOrganizationJsonLd } from "@/lib/seo/structured-data";

const capabilities = [
  "appRouter",
  "serverComponents",
  "typescript",
  "designSystem",
  "environment",
  "i18n",
] as const;

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return buildLocalizedMetadata({ locale, pathname: "/" });
}

export default async function HomePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  const [t, webSite] = await Promise.all([
    getTranslations("home"),
    buildLocalizedWebSiteJsonLd(locale),
  ]);
  const organization = siteConfig.organization;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-12 px-6 py-16 sm:px-10">
      {webSite ? <JsonLd data={webSite} /> : null}
      {organization ? <JsonLd data={buildOrganizationJsonLd(organization)} /> : null}
      <header className="flex flex-col gap-4">
        <p
          lang="en"
          translate="no"
          className="text-sm font-semibold tracking-widest text-muted-foreground uppercase"
        >
          {siteConfig.name}
        </p>
        <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          {t("title")}
        </h1>
        <p className="max-w-2xl text-lg text-pretty text-muted-foreground">{t("description")}</p>
      </header>

      <section aria-labelledby="capabilities-heading">
        <h2 id="capabilities-heading" className="sr-only">
          {t("capabilitiesHeading")}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map((capability) => (
            <li key={capability} className="flex">
              <article className="w-full rounded-lg border border-border bg-card p-6 text-card-foreground shadow-sm">
                <h3 className="leading-none font-semibold tracking-tight">
                  {t(`capabilities.${capability}.title`)}
                </h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t(`capabilities.${capability}.description`)}
                </p>
              </article>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-sm text-muted-foreground">
        {t.rich("renderedIn", {
          mode: serverEnv.NODE_ENV,
          file: "src/app/[locale]/page.tsx",
          code: (chunks) => <code className="font-mono">{chunks}</code>,
        })}
      </p>
    </main>
  );
}
