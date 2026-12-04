import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { WebVitalsGate } from "@/components/shared/web-vitals-gate";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { securityConfig } from "@/config/security";
import { siteConfig } from "@/config/site";
import { getLocaleDirection, isLocale, locales } from "@/i18n/config";
import { pickMessages, rootClientNamespaces } from "@/i18n/messages";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { getCspNonce } from "@/lib/security/nonce.server";
import { robotsMetadata } from "@/lib/seo/indexing";
import { getIndexingPolicy } from "@/lib/seo/indexing.server";
import { QueryProvider } from "@/providers/query-provider";
import { ThemeProvider } from "@/providers/theme-provider";

import "@/styles/globals.css";

// Prerender every supported locale. Other values are not rejected here (`dynamicParams` stays on
// for the nested dynamic routes); `resolveRequestLocale` renders the not-found page for them.
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "metadata" });
  return {
    ...(siteConfig.url === undefined ? {} : { metadataBase: new URL(siteConfig.url) }),
    applicationName: siteConfig.name,
    title: { default: siteConfig.name, template: siteConfig.titleTemplate },
    description: t("siteDescription"),
    // Default for pages that do not build their own metadata; `buildLocalizedMetadata` overrides it.
    robots: robotsMetadata(getIndexingPolicy()),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  const locale = await resolveRequestLocale(params);
  const messages = await getMessages();
  // Reading the nonce makes every page dynamic, so it happens only in `nonce` CSP mode.
  const nonce = securityConfig.cspMode === "nonce" ? await getCspNonce() : undefined;

  return (
    // suppressHydrationWarning (this element's own attributes only): next-themes sets the theme
    // class and color-scheme style on <html> before React hydrates, so they differ from the
    // server HTML by design. Mismatches anywhere else still surface as errors.
    <html lang={locale} dir={getLocaleDirection(locale)} suppressHydrationWarning>
      {/*
        suppressHydrationWarning applies only to this element's own attributes, not its children.
        Browser extensions (for example, ones that inject `cz-shortcut-listen`) modify <body>
        before React hydrates. Mismatches in page content still surface as errors.
      */}
      <body className="min-h-dvh" suppressHydrationWarning>
        {/*
          Locale, time zone, and formats come from `src/i18n/request.ts`. Only the root client
          namespaces are serialized here; subtrees add theirs with `ClientMessagesProvider`.
        */}
        <NextIntlClientProvider messages={pickMessages(messages, rootClientNamespaces)}>
          <ThemeProvider nonce={nonce}>
            <QueryProvider cachePartition={locale}>
              <TooltipProvider>{children}</TooltipProvider>
            </QueryProvider>
          </ThemeProvider>
          <Toaster />
          <WebVitalsGate />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
