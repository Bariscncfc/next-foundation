import type { Metadata } from "next";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { dashboardBase } from "../../_data/demo";

export const metadata: Metadata = { title: "Administration" };

export default async function AdministrationPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer width="md" className="flex flex-col gap-8">
      <PageHeader
        title="Administration"
        description="A parent item with its own page and nested links. It has no icon, so the collapsed sidebar shows its first letter."
      />
      <ContentCard
        title="Audit log"
        description="Shows the presentational ForbiddenState."
        footer={
          <Button asChild variant="outline">
            <Link href={`${dashboardBase}/admin/audit`}>Open audit log</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
