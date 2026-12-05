import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { serverEnv } from "@/config/env.server";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { type ApiError, isApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

import { NetworkingDemo } from "../_components/networking-demo";

export const metadata: Metadata = { title: "Networking" };

const itemsSchema = z.object({ items: z.array(z.object({ id: z.number(), name: z.string() })) });

type ServerOutcome =
  { ok: true; items: { id: number; name: string }[] } | { ok: false; error: ApiError };

async function loadItems(): Promise<ServerOutcome> {
  try {
    const { items } = await serverApi.get("/items", { schema: itemsSchema, cache: "no-store" });
    return { ok: true, items };
  } catch (error) {
    if (!isApiError(error)) throw error;
    return { ok: false, error };
  }
}

/** Server-side request through `serverApi`; it needs `API_BASE_URL` (the page works without it). */
async function ServerApiDemo() {
  await connection();
  if (serverEnv.API_BASE_URL === undefined) {
    return (
      <EmptyState
        as="h3"
        title="serverApi is not configured"
        description="Start the playground with API_BASE_URL=http://localhost:3000/api/playground to see a server-side request here."
      />
    );
  }
  const outcome = await loadItems();
  if (!outcome.ok) {
    return (
      <ErrorState as="h3" description={outcome.error.message} reference={outcome.error.requestId} />
    );
  }
  return (
    <ContentCard as="h3" title="serverApi.get('/items')" description="Rendered on the server.">
      <ul className="list-disc pl-5 text-sm">
        {outcome.items.map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
    </ContentCard>
  );
}

export default async function NetworkingShowcasePage({ params }: { params: LocaleParams }) {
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
                [{ label: "Showcase", href: "/showcase" }, { label: "Networking" }],
                locale,
              )}
            />
          }
          themeSwitcher={<ThemeSwitcher />}
        />
      }
    >
      <PageContainer className="flex flex-col gap-10">
        <PageHeader
          back={{ href: localizeHref("/showcase", locale), label: "All showcases" }}
          title="Networking"
          description="Playground-only demonstration of src/lib/api: loading, success, empty, validation, server error, timeout, cancellation, retry, and runtime response validation. The /api/playground fixtures never ship in generated applications."
        />
        <section aria-labelledby="client-heading" className="flex flex-col gap-4">
          <h2 id="client-heading" className="font-heading text-lg font-semibold">
            Browser requests
          </h2>
          <NetworkingDemo />
        </section>
        <section aria-labelledby="server-heading" className="flex flex-col gap-4">
          <h2 id="server-heading" className="font-heading text-lg font-semibold">
            Server request
          </h2>
          <Suspense fallback={<LoadingState showLabel label="Loading on the server…" />}>
            <ServerApiDemo />
          </Suspense>
        </section>
      </PageContainer>
    </AppShell>
  );
}
