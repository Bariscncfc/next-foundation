import type { Metadata } from "next";

import { AppShell } from "@/components/layouts/app-shell";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { ErrorTriggers } from "./_components/error-triggers";

export const metadata: Metadata = { title: "Error handling (showcase)" };

type ErrorShowcaseProps = {
  params: LocaleParams;
  searchParams: Promise<{ fail?: string }>;
};

export default async function ErrorShowcasePage({ params, searchParams }: ErrorShowcaseProps) {
  await resolveRequestLocale(params);
  if ((await searchParams).fail === "server") {
    // The message imitates a leaked secret: production responses must only carry the digest.
    throw new Error("Showcase server failure: password=hunter2 at /srv/internal/db.ts");
  }

  return (
    <AppShell>
      <PageContainer width="md" className="flex flex-col gap-8 py-12">
        <PageHeader
          title="Error handling"
          description="Route-level boundary, localized messages by error kind, retry for recoverable errors, and support references (P11). Switch the language to see localized error pages."
          actions={<LanguageSwitcher />}
        />
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Client render errors</h2>
          <ErrorTriggers />
        </section>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Server errors</h2>
          <p className="text-sm text-muted-foreground">
            The server throws an error whose message contains a fake credential. In production the
            browser only receives the digest, which matches the server log entry.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href={{ pathname: "/showcase/errors", query: { fail: "server" } }}>
                Throw on the server
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/showcase/errors/missing-page">Open a missing page (404)</Link>
            </Button>
          </div>
        </section>
      </PageContainer>
    </AppShell>
  );
}
