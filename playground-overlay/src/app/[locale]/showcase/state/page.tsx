import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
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
import { serverEnv } from "@/config/env.server";
import {
  CreatePersonForm,
  parsePeopleSearchParams,
  PeopleInfinitePanel,
  PeopleListPanel,
  PersonDetailPanel,
  SelectionStoreProvider,
} from "@/features/people";
import { prefetchPeopleList } from "@/features/people/server";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { getServerQueryClient } from "@/lib/query/server";

export const metadata: Metadata = { title: "State management" };

/**
 * The page is a Server Component: it parses the URL, prefetches the first page list through
 * `serverApi` into a request-scoped QueryClient, and hands the dehydrated cache to the browser.
 * Everything below the boundary is client-driven.
 */
async function PeopleExperience({ searchParams }: { searchParams: Promise<unknown> }) {
  // Environment and URL are read per request, so the route is never prerendered at build time.
  await connection();
  if (clientEnv.NEXT_PUBLIC_API_BASE_URL === undefined) {
    return (
      <EmptyState
        as="h2"
        title="The browser API client is not configured"
        description="Start the playground with NEXT_PUBLIC_API_BASE_URL=/api/playground and API_BASE_URL=http://localhost:3000/api/playground."
      />
    );
  }

  const { filters } = parsePeopleSearchParams(await searchParams);
  const queryClient = getServerQueryClient();
  // Without API_BASE_URL there is no server prefetch: the browser loads the list itself.
  if (serverEnv.API_BASE_URL !== undefined) await prefetchPeopleList(queryClient, filters);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <SelectionStoreProvider>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <PeopleListPanel />
          <div className="flex flex-col gap-6">
            <PersonDetailPanel />
            <CreatePersonForm />
          </div>
        </div>
        <PeopleInfinitePanel />
      </SelectionStoreProvider>
    </HydrationBoundary>
  );
}

// Typed explicitly: the global `PageProps` helper comes from `next typegen`, which CI runs after lint.
export default async function StateShowcasePage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: Promise<unknown>;
}) {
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
                [{ label: "Showcase", href: "/showcase" }, { label: "State management" }],
                locale,
              )}
            />
          }
          themeSwitcher={<ThemeSwitcher />}
        />
      }
    >
      <PageContainer className="flex flex-col gap-8">
        <PageHeader
          back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
          title="State management"
          description="Playground-only demonstration of TanStack Query and Zustand (P7): server state in Query, URL-owned filters, a persisted density preference, a request-scoped selection store, optimistic updates, and pagination. The /api/playground/people fixtures never ship in generated applications."
        />
        <Suspense fallback={<LoadingState showLabel label="Loading people…" />}>
          <PeopleExperience searchParams={searchParams} />
        </Suspense>
      </PageContainer>
    </AppShell>
  );
}
