import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { ContentCard } from "@/components/shared/content/content-card";
import { Skeleton } from "@/components/ui/skeleton";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { DemoSection, PerformanceShell } from "../_components/performance-shell";

export const metadata: Metadata = { title: "Streaming" };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stands in for a slow, independent data source (a report, a recommendation service). */
async function SlowPanel({ title, delayMs }: { title: string; delayMs: number }) {
  await connection();
  await wait(delayMs);
  return (
    <ContentCard
      as="h3"
      title={title}
      description={`Streamed after about ${delayMs} ms, independently of the other panel.`}
    >
      <p className="text-sm">Rendered at {new Date().toISOString()}</p>
    </ContentCard>
  );
}

/** Same footprint as the panel, so nothing moves when it arrives (no layout shift). */
function PanelSkeleton() {
  return <Skeleton aria-busy="true" className="h-36 w-full rounded-xl" />;
}

export default async function StreamingShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  return (
    <PerformanceShell
      locale={locale}
      parent
      title="Streaming"
      description="The page shell is sent immediately; each Suspense boundary streams in when its data is ready. One boundary per independent slow source, not one per component."
    >
      <DemoSection id="panels-heading" title="Independent boundaries">
        <div className="grid gap-4 md:grid-cols-2">
          <Suspense fallback={<PanelSkeleton />}>
            <SlowPanel title="Fast source" delayMs={600} />
          </Suspense>
          <Suspense fallback={<PanelSkeleton />}>
            <SlowPanel title="Slow source" delayMs={1800} />
          </Suspense>
        </div>
      </DemoSection>
    </PerformanceShell>
  );
}
