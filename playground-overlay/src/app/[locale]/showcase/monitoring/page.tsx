import type { Metadata } from "next";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { monitoringConfig } from "@/config/monitoring";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

export const metadata: Metadata = { title: "Monitoring" };

export default async function MonitoringShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  const trail = [{ label: "Showcase", href: "/showcase" }, { label: "Monitoring" }];

  return (
    <AppShell
      header={
        <AppHeader
          width="lg"
          brand={
            <Link href="/showcase" className="font-semibold">
              Showcase
            </Link>
          }
          breadcrumbs={
            <Breadcrumbs
              label="Header breadcrumb"
              className="ml-2"
              items={localizeBreadcrumbs(trail, locale)}
            />
          }
          themeSwitcher={<ThemeSwitcher />}
        />
      }
    >
      <PageContainer className="flex flex-col gap-10">
        <PageHeader
          back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
          title="Observability"
          description="Playground-only view of the P14 monitoring defaults. Nothing here requires a collector, DSN, or credentials."
        />

        <section aria-labelledby="config-heading" className="flex flex-col gap-4">
          <h2 id="config-heading" className="text-lg font-semibold">
            Resolved configuration
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <ContentCard
              as="h3"
              title="Structured logs"
              description="Always available on stdout/stderr."
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Level</dt>
                <dd>
                  <code>{monitoringConfig.logLevel}</code>
                </dd>
                <dt className="text-muted-foreground">Service</dt>
                <dd>
                  <code>{monitoringConfig.serviceName}</code>
                </dd>
                <dt className="text-muted-foreground">API metrics</dt>
                <dd>
                  <code>{String(monitoringConfig.apiMetrics)}</code>
                </dd>
              </dl>
            </ContentCard>
            <ContentCard
              as="h3"
              title="Optional exporters"
              description="Disabled until an endpoint or DSN is configured."
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">OpenTelemetry</dt>
                <dd>
                  <code>{String(monitoringConfig.otelEnabled)}</code>
                </dd>
                <dt className="text-muted-foreground">Sentry adapter</dt>
                <dd>
                  <code>{String(monitoringConfig.sentryEnabled)}</code>
                </dd>
                <dt className="text-muted-foreground">Web Vitals</dt>
                <dd>
                  <code>{String(monitoringConfig.webVitals)}</code>
                </dd>
              </dl>
            </ContentCard>
          </div>
        </section>

        <section aria-labelledby="usage-heading" className="flex flex-col gap-4">
          <h2 id="usage-heading" className="text-lg font-semibold">
            How to enable
          </h2>
          <ContentCard
            as="h3"
            title="Environment flags"
            description="See .env.example. Correlation ids are always set by the Proxy as x-request-id."
          >
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>
                <code>OTEL_ENABLED=true</code> or set <code>OTEL_EXPORTER_OTLP_ENDPOINT</code>
              </li>
              <li>
                <code>SENTRY_DSN</code> plus optional <code>@sentry/nextjs</code> install
              </li>
              <li>
                <code>NEXT_PUBLIC_WEB_VITALS=true</code> plus optional{" "}
                <code>NEXT_PUBLIC_WEB_VITALS_ENDPOINT=/api/monitoring/vitals</code> (playground
                intake only)
              </li>
            </ul>
          </ContentCard>
        </section>
      </PageContainer>
    </AppShell>
  );
}
