import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { Badge } from "@/components/ui/badge";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { dashboardBase, demoUsers } from "../../../_data/demo";

type Props = { params: LocaleParams<{ userId: string }> };

function findUser(id: string) {
  return demoUsers.find((user) => user.id === id);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = findUser((await params).userId);
  return { title: user?.name ?? "User" };
}

export default async function UserDetailPage({ params }: Props) {
  await resolveRequestLocale(params);
  const user = findUser((await params).userId);
  if (!user) notFound();

  return (
    <PageContainer width="md" className="flex flex-col gap-8">
      <PageHeader
        back={{ href: `${dashboardBase}/users`, label: "Back to users" }}
        title={user.name}
        description={user.email}
        actions={<Badge variant="secondary">{user.role}</Badge>}
      />
      <ContentCard title="Details" description="Static demonstration data.">
        <dl className="grid gap-3 sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted-foreground">Identifier</dt>
          <dd className="font-mono break-all">{user.id}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd className="break-all">{user.email}</dd>
        </dl>
      </ContentCard>
    </PageContainer>
  );
}
