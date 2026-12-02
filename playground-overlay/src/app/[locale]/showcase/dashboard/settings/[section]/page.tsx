import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { type SettingsSection, settingsSections } from "../../../_data/demo";

type Props = { params: LocaleParams<{ section: string }> };

function findSection(section: string) {
  return section in settingsSections ? settingsSections[section as SettingsSection] : undefined;
}

export function generateStaticParams() {
  return Object.keys(settingsSections).map((section) => ({ section }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: findSection((await params).section)?.title ?? "Settings" };
}

export default async function SettingsSectionPage({ params }: Props) {
  await resolveRequestLocale(params);
  const section = findSection((await params).section);
  if (!section) notFound();

  return (
    <PageContainer width="md" className="flex flex-col gap-8">
      <PageHeader title={section.title} description={section.description} />
      <ContentCard
        title="Nested navigation"
        description="Settings is a heading-only item: it groups links and expands automatically when one of them is active."
      />
    </PageContainer>
  );
}
