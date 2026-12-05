import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { clientEnv } from "@/config/env.client";
import { AuthHeaderAccountSlot } from "@/features/auth-showcase";
import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { DataManagementShowcase } from "@/features/projects";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { AuthShowcaseProvider } from "../auth/_provider";

export const metadata: Metadata = { title: "Forms & data management" };

const RETURN_TO = "/showcase/data-management";

export default async function DataManagementShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  // Session and environment are read per request, so the route is never prerendered.
  await connection();
  const session = await playgroundAuthRuntime.requireSession({
    loginPath: localizeHref("/showcase/auth/login", locale),
    returnTo: localizeHref(RETURN_TO, locale),
  });

  return (
    <AuthShowcaseProvider initialSession={session}>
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
                  [{ label: "Showcase", href: "/showcase" }, { label: "Forms & data" }],
                  locale,
                )}
              />
            }
            themeSwitcher={<ThemeSwitcher />}
            userMenu={<AuthHeaderAccountSlot />}
          />
        }
      >
        <PageContainer width="lg" className="flex flex-col gap-8">
          <PageHeader
            back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
            title="Forms & data management"
            description="Playground-only projects feature (P9): React Hook Form and Zod forms with backend field errors, unsaved-changes protection, file uploads, and TanStack Table in server, client, and cursor modes with URL state. The /api/playground/projects fixtures never ship in generated applications."
          />
          {clientEnv.NEXT_PUBLIC_API_BASE_URL === undefined ? (
            <EmptyState
              as="h2"
              title="The browser API client is not configured"
              description="Start the playground with NEXT_PUBLIC_API_BASE_URL=/api/playground."
            />
          ) : (
            // useSearchParams() in the table needs a Suspense boundary.
            <Suspense fallback={<LoadingState showLabel label="Loading projects…" />}>
              <DataManagementShowcase />
            </Suspense>
          )}
        </PageContainer>
      </AppShell>
    </AuthShowcaseProvider>
  );
}
