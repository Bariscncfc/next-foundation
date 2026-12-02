import type { Metadata } from "next";

import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { SectionHeader } from "@/components/shared/content/section-header";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { publicBase, publicPages } from "../_data/demo";

export const metadata: Metadata = { title: "Home" };

export default async function PublicHomePage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <>
      <PageContainer width="md" className="flex flex-col items-start gap-6 py-16 sm:py-24">
        <h1 className="font-heading text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          A public website shell built from the same design system.
        </h1>
        <p className="max-w-2xl text-lg text-pretty text-muted-foreground">
          Responsive header navigation, an accessible mobile drawer, configurable width, and a
          footer slot. Resize the window below 768 px to see the drawer.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href={`${publicBase}/features`}>Explore features</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={`${publicBase}/pricing`}>See pricing</Link>
          </Button>
        </div>
      </PageContainer>
      <PageContainer className="flex flex-col gap-6 pb-16">
        <SectionHeader title="Pages" description="Static pages that show active navigation." />
        <ul className="grid gap-4 sm:grid-cols-2">
          {Object.entries(publicPages).map(([slug, page]) => (
            <li key={slug} className="flex">
              <ContentCard
                className="w-full"
                as="h3"
                title={page.title}
                description={page.description}
                footer={
                  <Button asChild variant="link" className="px-0">
                    <Link href={`${publicBase}/${slug}`}>Open {page.title.toLowerCase()}</Link>
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      </PageContainer>
    </>
  );
}
