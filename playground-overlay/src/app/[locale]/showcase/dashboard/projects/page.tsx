import { FolderPlusIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";

import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader title="Projects" description="An empty collection with a call to action." />
      <EmptyState
        icon={<FolderPlusIcon />}
        title="No projects yet"
        description="Projects group your work. Create the first one to get started."
        action={
          <>
            <Button>
              <PlusIcon aria-hidden="true" />
              Create project
            </Button>
            <Button asChild variant="outline">
              <Link href="/showcase/components">See all states</Link>
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}
