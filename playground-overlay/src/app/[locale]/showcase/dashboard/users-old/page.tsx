import { ArchiveIcon } from "lucide-react";
import type { Metadata } from "next";

import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

export const metadata: Metadata = { title: "Archived users" };

export default async function ArchivedUsersPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Archived users"
        description="This path starts with “/users” but is not inside it: only this item is active in the sidebar."
      />
      <EmptyState
        icon={<ArchiveIcon />}
        title="No archived users"
        description="Users you archive appear here."
      />
    </PageContainer>
  );
}
