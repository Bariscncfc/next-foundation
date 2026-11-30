import type { Metadata } from "next";
import Link from "next/link";

import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";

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
    href: "/design-system",
    title: "Design system",
    description: "Tokens and primitives (P4).",
  },
] as const;

export default function ShowcaseIndexPage() {
  return (
    <AppShell>
      <PageContainer width="md" className="flex flex-col gap-8 py-12">
        <PageHeader
          title="Layout showcase"
          description="Playground-only demonstrations of the P5 layouts and shared components. These routes never ship in generated applications."
          actions={<ThemeSwitcher />}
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
