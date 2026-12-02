import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { dashboardBase, demoUsers } from "../../_data/demo";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Users"
        description="Detail pages use a dynamic segment; breadcrumbs show the user's name, never the id."
      />
      <ContentCard
        title="Members"
        description={`${demoUsers.length} people`}
        contentClassName="px-0"
      >
        <ul className="divide-y">
          {demoUsers.map((user) => (
            <li key={user.id}>
              <Link
                href={`${dashboardBase}/users/${user.id}`}
                className="flex items-center gap-4 px-6 py-3 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-muted-foreground">{user.email}</span>
                </span>
                <Badge variant="secondary">{user.role}</Badge>
                <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </ContentCard>
    </PageContainer>
  );
}
