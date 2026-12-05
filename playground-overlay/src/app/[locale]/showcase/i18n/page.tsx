import type { Metadata } from "next";
import { createTranslator } from "next-intl";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";

import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { defaultTimeZone, getLocaleDirection, type Locale } from "@/i18n/config";
import { localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { buildLocalizedMetadata } from "@/i18n/seo.server";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import {
  createFieldErrorCodeMessages,
  createLocalizedValidators,
  createValidationErrorMap,
} from "@/i18n/validation";
import { mapFieldErrors } from "@/lib/forms/field-errors.api";
import { dateOnlyToUtcDate } from "@/utils/dates";

import en from "./_messages/en.json";
import tr from "./_messages/tr.json";

// Playground-only copy lives next to the page; the template's catalogs stay free of demo text.
const pageMessages = { en, tr } satisfies Record<Locale, typeof en>;

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveRequestLocale(params);
  return { title: pageMessages[locale].title };
}

// Fixed instants keep the server output deterministic (no "now" during rendering).
const SAMPLE_INSTANT = new Date("2026-03-14T09:30:00Z");
const SAMPLE_PAST = new Date("2026-03-11T09:30:00Z");

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b py-2 last:border-b-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

export default async function I18nShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  const t = createTranslator({ locale, messages: pageMessages[locale] });
  const [format, tValidation] = await Promise.all([getFormatter(), getTranslations("validation")]);

  // Per-parse error map and localized builders: nothing is configured globally.
  const errorMap = createValidationErrorMap(tValidation);
  const validators = createLocalizedValidators(tValidation, locale);
  const schema = z.object({
    name: z.string().min(3),
    email: z.email(),
    seats: validators.numberInput({ integer: true, min: 1, max: 50 }),
    start: validators.dateOnlyInput({ min: "2026-01-01" }),
  });
  const result = schema.safeParse(
    { name: "A", email: "not-an-email", seats: "120", start: "2025-12-31" },
    { error: errorMap },
  );
  const issues = result.success
    ? []
    : result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));

  const backendErrors = [
    { field: "name", code: "too_short", message: "name: length must be >= 3" },
    { field: "email", code: "already_exists", message: "duplicate key value" },
    { field: "slug", code: "unknown_code", message: "Backend message kept for unknown codes." },
  ];
  const mapped = mapFieldErrors(backendErrors, {
    fields: ["name", "email", "slug"],
    messageForCode: createFieldErrorCodeMessages(tValidation),
  });

  const metadata = await buildLocalizedMetadata({ locale, pathname: "/pricing", title: "Pricing" });

  return (
    <AppShell>
      <PageContainer width="md" className="flex flex-col gap-8 py-12">
        <PageHeader
          back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
          breadcrumbs={localizeBreadcrumbs(
            [{ label: "Showcase", href: "/showcase" }, { label: t("title") }],
            locale,
          )}
          title={t("title")}
          description={t("description")}
          actions={<LanguageSwitcher />}
        />

        <ContentCard as="h2" title={t("locale.title")} description={t("locale.description")}>
          <dl className="text-sm" data-testid="i18n-locale">
            <Row label={t("locale.locale")} value={locale} />
            <Row label={t("locale.direction")} value={getLocaleDirection(locale)} />
            <Row label={t("locale.timeZone")} value={defaultTimeZone} />
          </dl>
        </ContentCard>

        <ContentCard
          as="h2"
          title={t("formatting.title")}
          description={t("formatting.description")}
        >
          <dl className="text-sm" data-testid="i18n-formatting">
            <Row label={t("formatting.date")} value={format.dateTime(SAMPLE_INSTANT, "long")} />
            <Row
              label={t("formatting.dateTime")}
              value={format.dateTime(SAMPLE_INSTANT, "dateTime")}
            />
            <Row
              label={t("formatting.dateOnly")}
              value={format.dateTime(dateOnlyToUtcDate("2026-03-14"), "dateOnly")}
            />
            <Row label={t("formatting.number")} value={format.number(1234567.891, "decimal")} />
            <Row label={t("formatting.percent")} value={format.number(0.256, "percent")} />
            <Row label={t("formatting.compact")} value={format.number(12500, "compact")} />
            <Row
              label={t("formatting.currency", { currency: "EUR" })}
              value={format.number(1299.5, { style: "currency", currency: "EUR" })}
            />
            <Row
              label={t("formatting.currency", { currency: "TRY" })}
              value={format.number(1299.5, { style: "currency", currency: "TRY" })}
            />
            <Row
              label={t("formatting.relative")}
              value={format.relativeTime(SAMPLE_PAST, SAMPLE_INSTANT)}
            />
            <Row
              label={t("formatting.list")}
              value={format.list(["Next.js", "React", "TypeScript"], "and")}
            />
            <Row
              label={t("formatting.plural")}
              value={[0, 1, 5].map((count) => t("formatting.files", { count })).join(" · ")}
            />
          </dl>
        </ContentCard>

        <ContentCard
          as="h2"
          title={t("validation.title")}
          description={t("validation.description")}
        >
          <ul className="flex flex-col gap-1 text-sm" data-testid="i18n-validation">
            {issues.map((issue) => (
              <li key={issue.path}>
                <code className="font-mono text-xs">{issue.path}</code>: {issue.message}
              </li>
            ))}
          </ul>
          <h3 className="mt-4 text-sm font-medium">{t("validation.codes")}</h3>
          <table className="mt-2 w-full text-left text-sm" data-testid="i18n-error-codes">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 font-normal">{t("validation.code")}</th>
                <th className="py-1 font-normal">{t("validation.message")}</th>
              </tr>
            </thead>
            <tbody>
              {mapped.fieldErrors.map((error, index) => (
                <tr key={error.name} className="border-t">
                  <td className="py-1">
                    <code className="font-mono text-xs">{backendErrors[index]?.code}</code>
                  </td>
                  <td className="py-1">{error.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ContentCard>

        <ContentCard as="h2" title={t("seo.title")} description={t("seo.description")}>
          <pre
            className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs"
            data-testid="i18n-metadata"
          >
            {JSON.stringify(
              {
                alternates: metadata.alternates,
                robots: metadata.robots,
                openGraph: metadata.openGraph,
              },
              null,
              2,
            )}
          </pre>
        </ContentCard>
      </PageContainer>
    </AppShell>
  );
}
