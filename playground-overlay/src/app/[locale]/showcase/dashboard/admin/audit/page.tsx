import type { Metadata } from "next";

import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { ForbiddenState } from "@/components/shared/feedback/forbidden-state";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { dashboardBase } from "../../../_data/demo";

export const metadata: Metadata = { title: "Audit log" };

// Demo only: a real route decides access on the server (P8) before rendering this state.
export default async function AuditLogPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader title="Audit log" />
      <ForbiddenState
        action={
          <Button asChild variant="outline">
            <Link href={dashboardBase}>Back to overview</Link>
          </Button>
        }
      />
    </PageContainer>
  );
}
