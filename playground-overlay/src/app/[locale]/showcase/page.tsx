import type { Metadata } from "next";

import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

export const metadata: Metadata = { title: "Layout showcase" };

const showcases = [
  {
    href: "/showcase/dashboard",
    title: "Dashboard layout",
    description: "Collapsible sidebar, nested and active navigation, header slots, breadcrumbs.",
  },
  {
    href: "/showcase/public",
    title: "Public layout",
    description: "Website header with responsive navigation, call to action, and footer.",
  },
  {
    href: "/showcase/auth",
    title: "Authentication & authorization",
    description:
      "Session lifecycle, token rotation, RBAC, guards, filtered navigation, and AuthLayout (P5/P8).",
  },
  {
    href: "/showcase/components",
    title: "Shared components",
    description: "Page and section headers, cards, feedback states, and ConfirmDialog.",
  },
  {
    href: "/showcase/networking",
    title: "Networking",
    description:
      "HTTP client scenarios: errors, timeout, cancellation, retry, and validation (P6).",
  },
  {
    href: "/showcase/state",
    title: "State management",
    description:
      "TanStack Query hydration, mutations, pagination, Zustand stores, and URL state (P7).",
  },
  {
    href: "/showcase/data-management",
    title: "Forms & data management",
    description:
      "React Hook Form and Zod, backend field errors, uploads, and TanStack Table modes (P9).",
  },
  {
    href: "/showcase/i18n",
    title: "Internationalization & SEO",
    description:
      "Locale routing, ICU formatting, localized validation, and metadata helpers (P10).",
  },
  {
    href: "/showcase/errors",
    title: "Error handling",
    description:
      "Route-level error boundary, localized messages, retry, and safe references (P11).",
  },
  {
    href: "/showcase/performance",
    title: "Performance & caching",
    description:
      "Rendering strategies, Data Cache policies, revalidation, streaming, and code splitting (P12).",
  },
  {
    href: "/showcase/monitoring",
    title: "Observability",
    description:
      "Structured logs, correlation ids, optional OpenTelemetry/Sentry, and Web Vitals gates (P14).",
  },
  {
    href: "/design-system",
    title: "Design system",
    description: "Tokens and primitives (P4).",
  },
] as const;

export default async function ShowcaseIndexPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <AppShell>
      <PageContainer width="md" className="flex flex-col gap-8 py-12">
        <PageHeader
          title="Layout showcase"
          description="Playground-only demonstrations of the P5 layouts and shared components. These routes never ship in generated applications."
          actions={
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeSwitcher />
            </div>
          }
        />
        <ul className="grid gap-4 sm:grid-cols-2">
          {showcases.map((showcase) => (
            <li key={showcase.href} className="flex">
              <ContentCard
                className="w-full"
                as="h2"
                title={showcase.title}
                description={showcase.description}
                footer={
                  <Button asChild variant="outline" size="sm">
                    <Link href={showcase.href}>Open {showcase.title.toLowerCase()}</Link>
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      </PageContainer>
    </AppShell>
  );
}
