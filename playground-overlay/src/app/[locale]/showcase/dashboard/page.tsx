import { ArrowRightIcon, DownloadIcon } from "lucide-react";
import type { Metadata } from "next";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { SectionHeader } from "@/components/shared/content/section-header";
import { Button } from "@/components/ui/button";
import { serverEnv } from "@/config/env.server";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { dashboardBase, demoUsers } from "../_data/demo";

export const metadata: Metadata = { title: "Overview" };

const stats = [
  { label: "Members", value: String(demoUsers.length), note: "Static demo data" },
  { label: "Projects", value: "0", note: "See the empty state" },
  { label: "Plan", value: "Team", note: "Billing lives under Settings" },
] as const;

export default async function DashboardOverviewPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Overview"
        description="A reusable dashboard shell: collapsible sidebar, mobile drawer, sticky header with breadcrumbs, and scrollable content."
        actions={
          <>
            <Button variant="outline">
              <DownloadIcon aria-hidden="true" />
              Export
            </Button>
            <Button asChild>
              <Link href={`${dashboardBase}/users`}>
                View users
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </Button>
          </>
        }
      />

      <section aria-labelledby="stats-heading" className="flex flex-col gap-4">
        <SectionHeader
          headingId="stats-heading"
          title="At a glance"
          description="Cards compose the Card primitives through ContentCard."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stats.map((stat) => (
            <li key={stat.label} className="flex">
              <ContentCard className="w-full" as="h3" title={stat.label} description={stat.note}>
                <p className="font-heading text-3xl font-semibold tabular-nums">{stat.value}</p>
              </ContentCard>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="try-heading" className="flex flex-col gap-4">
        <SectionHeader headingId="try-heading" title="Things to try" />
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Collapse the sidebar with the header button, the rail, or Ctrl+B (⌘B).</li>
          <li>Reload: the collapsed state persists through the sidebar_state cookie.</li>
          <li>Open “Archived users”: “Users” must not be highlighted.</li>
          <li>Narrow the window below 768 px to switch to the navigation drawer.</li>
        </ul>
        <p className="text-sm text-muted-foreground">
          This page is a Server Component rendered inside the client sidebar provider; it reads a
          server-only module (<code className="font-mono">NODE_ENV={serverEnv.NODE_ENV}</code>).
        </p>
      </section>
    </PageContainer>
  );
}
