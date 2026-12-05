import type { ReactNode } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import type { Locale } from "@/i18n/config";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";

export function PerformanceShell({
  locale,
  title,
  description,
  parent,
  children,
}: {
  locale: Locale;
  title: string;
  description: string;
  /** Set on sub-pages: links back to the performance overview. */
  parent?: boolean;
  children: ReactNode;
}) {
  const trail = parent
    ? [
        { label: "Showcase", href: "/showcase" },
        { label: "Performance", href: "/showcase/performance" },
        { label: title },
      ]
    : [{ label: "Showcase", href: "/showcase" }, { label: title }];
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
          back={
            parent
              ? { href: localizeHref("/showcase/performance", locale), label: "Performance" }
              : { href: localizeHref("/showcase", locale), label: "All showcases" }
          }
          title={title}
          description={description}
        />
        {children}
      </PageContainer>
    </AppShell>
  );
}

export function DemoSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="font-heading text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
