import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ContentCard } from "@/components/shared/content/content-card";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Button } from "@/components/ui/button";
import { serverEnv } from "@/config/env.server";
import type { Locale } from "@/i18n/config";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { isApiError } from "@/lib/api/errors";

import { DemoSection, PerformanceShell } from "../_components/performance-shell";
import { type Catalog, getCatalog, getUncachedCatalog } from "../_data/catalog";
import { expireCatalog, revalidateCatalogLocale } from "../actions";

export const metadata: Metadata = { title: "Data Cache" };

function CatalogCard({
  title,
  description,
  catalog,
}: {
  title: string;
  description: string;
  catalog: Catalog;
}) {
  return (
    <ContentCard as="h3" title={title} description={description}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Backend call</dt>
        <dd>#{catalog.backendCall}</dd>
        <dt className="text-muted-foreground">Generated at</dt>
        <dd>
          <time dateTime={catalog.generatedAt}>{catalog.generatedAt}</time>
        </dd>
        <dt className="text-muted-foreground">Items</dt>
        <dd>{catalog.items.map((item) => item.name).join(", ")}</dd>
      </dl>
    </ContentCard>
  );
}

async function CatalogDemo({ locale }: { locale: Locale }) {
  await connection();
  if (serverEnv.API_BASE_URL === undefined) {
    return (
      <EmptyState
        as="h3"
        title="serverApi is not configured"
        description="Start the playground with API_BASE_URL=http://localhost:3000/api/playground to use the fixture backend."
      />
    );
  }
  let catalogs: [Catalog, Catalog];
  try {
    catalogs = await Promise.all([getCatalog(locale), getUncachedCatalog(locale)]);
  } catch (error) {
    if (!isApiError(error)) throw error;
    return <ErrorState as="h3" description={error.message} reference={error.requestId} />;
  }
  const [cached, uncached] = catalogs;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <CatalogCard
        title="cachePolicy.public"
        description="Shared Data Cache entry for this locale. Reloading keeps the backend call number until a tag is revalidated or an hour passes."
        catalog={cached}
      />
      <CatalogCard
        title="cachePolicy.noStore"
        description="Personalized data is never stored: every render reaches the backend."
        catalog={uncached}
      />
    </div>
  );
}

export default async function CachingShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  return (
    <PerformanceShell
      locale={locale}
      parent
      title="Data Cache"
      description="Server reads through serverApi with explicit cache policies, and the three ways to refresh them. The page itself is dynamic; only the fetch results are cached."
    >
      <DemoSection id="reads-heading" title="Cached and uncached reads">
        <Suspense fallback={<LoadingState showLabel label="Loading on the server…" />}>
          <CatalogDemo locale={locale} />
        </Suspense>
      </DemoSection>
      <DemoSection id="revalidate-heading" title="On-demand revalidation">
        <div className="flex flex-wrap gap-3">
          <form action={revalidateCatalogLocale.bind(null, locale)}>
            <Button type="submit" variant="outline">
              Revalidate the &quot;{locale}&quot; tag (stale-while-revalidate)
            </Button>
          </form>
          <form action={expireCatalog}>
            <Button type="submit" variant="outline">
              Expire every locale now (read-your-own-writes)
            </Button>
          </form>
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          After stale-while-revalidate the next render still shows the old entry while a fresh one
          is fetched; the render after that shows the new backend call. Expiring from a Server
          Action makes the action&apos;s own response fresh. The other locale keeps its entry after
          a locale-scoped revalidation.
        </p>
      </DemoSection>
    </PerformanceShell>
  );
}
