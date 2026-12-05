import { InboxIcon } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { SectionHeader } from "@/components/shared/content/section-header";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { ForbiddenState } from "@/components/shared/feedback/forbidden-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { PageSkeleton } from "@/components/shared/feedback/page-skeleton";
import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { ConfirmDialogDemos } from "../_components/confirm-dialog-demos";
import { ErrorRetryDemo } from "../_components/error-retry-demo";

export const metadata: Metadata = { title: "Shared components" };

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <SectionHeader headingId={id} title={title} description={description} />
      {children}
    </section>
  );
}

export default async function SharedComponentsPage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  return (
    <AppShell
      header={
        <AppHeader
          width="lg"
          brand={
            <Link href="/showcase" className="font-semibold">
              Showcase
            </Link>
          }
          breadcrumbs={
            <Breadcrumbs
              label="Header breadcrumb"
              className="ml-2"
              items={localizeBreadcrumbs(
                [{ label: "Showcase", href: "/showcase" }, { label: "Shared components" }],
                locale,
              )}
            />
          }
          themeSwitcher={<ThemeSwitcher />}
        />
      }
    >
      <PageContainer className="flex flex-col gap-12">
        <PageHeader
          back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
          breadcrumbs={localizeBreadcrumbs(
            [
              { label: "Showcase", href: "/showcase" },
              { label: "A deliberately long parent label that must truncate", href: "/showcase" },
              { label: "Another intermediate level" },
              { label: "Shared components" },
            ],
            locale,
          )}
          title="Shared components"
          description="Content and feedback components from src/components/shared, in both themes. Breadcrumbs above collapse to first and last items on small screens."
          actions={
            <>
              <Button variant="outline">Secondary</Button>
              <Button>Primary action</Button>
            </>
          }
        />

        <Section id="content-heading" title="Content" description="SectionHeader and ContentCard.">
          <div className="grid gap-4 md:grid-cols-2">
            <ContentCard
              as="h3"
              title="ContentCard"
              description="Title, description, header action, content, and footer."
              action={
                <Button size="sm" variant="ghost">
                  Edit
                </Button>
              }
              footer={<Button size="sm">Save</Button>}
            >
              <p>Composes the Card primitives instead of re-implementing them.</p>
            </ContentCard>
            <ContentCard
              as="h3"
              title="A content card with a very long title that wraps across several lines without overflowing"
            >
              <p className="wrap-break-word">
                Long unbroken text: averyveryveryveryveryveryveryveryverylongwordwithoutspaces
              </p>
            </ContentCard>
          </div>
        </Section>

        <Section id="empty-heading" title="Empty and forbidden states">
          <div className="grid gap-4 lg:grid-cols-2">
            <EmptyState
              as="h3"
              icon={<InboxIcon />}
              title="No messages"
              description="New messages appear here."
              action={<Button>Compose</Button>}
            />
            <ForbiddenState as="h3" />
          </div>
        </Section>

        <Section
          id="error-heading"
          title="Error states"
          description="Generic messages only: raw errors and stack traces are never displayed."
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <ErrorRetryDemo />
            <ErrorState
              as="h3"
              description="Server-rendered variant: retry is a link because callbacks need a Client Component."
              action={
                <Button asChild variant="outline">
                  <Link href="/showcase/components">Reload</Link>
                </Button>
              }
            />
          </div>
        </Section>

        <Section id="loading-heading" title="Loading states">
          <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
            <div className="rounded-xl border">
              <LoadingState label="Loading activity…" showLabel />
            </div>
            <div className="rounded-xl border p-6">
              <PageSkeleton cards={2} rows={2} />
            </div>
          </div>
        </Section>

        <Section
          id="confirm-heading"
          title="ConfirmDialog"
          description="Controlled; pending state blocks duplicate confirmations, Cancel, and Escape."
        >
          <ConfirmDialogDemos />
        </Section>
      </PageContainer>
    </AppShell>
  );
}
