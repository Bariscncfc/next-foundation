import type { Metadata } from "next";

import { ContentCard } from "@/components/shared/content/content-card";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { LazyDateExplorer } from "./_components/lazy-date-explorer";
import { DemoSection, PerformanceShell } from "./_components/performance-shell";
import { revalidateOverviewPage } from "./actions";

export const metadata: Metadata = { title: "Performance" };

// Time-based ISR: prerendered at build time, regenerated in the background at most once a minute.
export const revalidate = 60;

const strategies = [
  ["Static (SSG)", "Same for every visitor, known at build time", "Home, marketing, docs"],
  ["ISR (time)", "Public, may be minutes old", "This page (revalidate = 60)"],
  ["ISR (on demand)", "Public, changes on known events", "Tag or path revalidation"],
  ["Dynamic", "Per request: session, cookies, search params", "Dashboards, the caching demo"],
  ["Streaming", "Dynamic with slow parts", "Suspense boundaries"],
] as const;

export default async function PerformanceShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  const renderedAt = new Date().toISOString();

  return (
    <PerformanceShell
      locale={locale}
      title="Performance"
      description="Playground-only demonstration of rendering strategies, Data Cache policies, revalidation, streaming, and code splitting. Nothing here ships in generated applications."
    >
      <DemoSection id="strategies-heading" title="Rendering strategies">
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th scope="col" className="p-2 font-medium">
                  Strategy
                </th>
                <th scope="col" className="p-2 font-medium">
                  Use when the data is…
                </th>
                <th scope="col" className="p-2 font-medium">
                  Example
                </th>
              </tr>
            </thead>
            <tbody>
              {strategies.map(([strategy, when, example]) => (
                <tr key={strategy} className="border-t">
                  <td className="p-2 font-medium">{strategy}</td>
                  <td className="p-2">{when}</td>
                  <td className="p-2 text-muted-foreground">{example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DemoSection>

      <DemoSection id="isr-heading" title="Time-based and path-based revalidation">
        <ContentCard
          as="h3"
          title="This page is ISR"
          description="In a production build the timestamp changes at most once a minute, or right after the path is revalidated (in every locale). In development every request renders."
        >
          <p className="text-sm">
            Rendered at <time dateTime={renderedAt}>{renderedAt}</time>
          </p>
          <form action={revalidateOverviewPage} className="mt-4">
            <Button type="submit" variant="outline">
              Revalidate this path
            </Button>
          </form>
        </ContentCard>
      </DemoSection>

      <DemoSection id="split-heading" title="Interaction-gated code splitting">
        <p className="max-w-prose text-sm text-muted-foreground">
          The calendar library is not part of this page&apos;s initial JavaScript. It is requested
          when you press the button (watch the network panel). Shared date fields and filters load
          it the same way when their popover first opens.
        </p>
        <LazyDateExplorer />
      </DemoSection>

      <DemoSection id="more-heading" title="More demonstrations">
        <ul className="flex flex-wrap gap-3">
          <li>
            <Button asChild variant="outline">
              <Link href="/showcase/performance/caching">Data Cache and tag revalidation</Link>
            </Button>
          </li>
          <li>
            <Button asChild variant="outline">
              <Link href="/showcase/performance/streaming">Streaming with Suspense</Link>
            </Button>
          </li>
        </ul>
      </DemoSection>
    </PerformanceShell>
  );
}
