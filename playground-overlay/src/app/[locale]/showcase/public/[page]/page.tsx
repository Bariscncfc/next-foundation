import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { publicBase, publicPages } from "../../_data/demo";

type Props = { params: LocaleParams<{ page: string }> };

function findPage(slug: string) {
  return slug in publicPages ? publicPages[slug as keyof typeof publicPages] : undefined;
}

export function generateStaticParams() {
  return Object.keys(publicPages).map((page) => ({ page }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: findPage((await params).page)?.title ?? "Page" };
}

export default async function PublicStaticPage({ params }: Props) {
  const locale = await resolveRequestLocale(params);
  const page = findPage((await params).page);
  if (!page) notFound();

  return (
    <PageContainer width="md" className="py-12 sm:py-16">
      <PageHeader
        breadcrumbs={localizeBreadcrumbs(
          [{ label: "Home", href: publicBase }, { label: page.title }],
          locale,
        )}
        title={page.title}
        description={page.description}
      />
    </PageContainer>
  );
}
