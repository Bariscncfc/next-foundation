import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AuthHeaderAccountSlot,
  ProtectedActionCard,
  type ProtectedActionOutcome,
} from "@/features/auth-showcase";
import { playgroundAuthorization, playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { isAuthenticationError } from "@/lib/auth/errors";
import { filterNavigationByAccess } from "@/lib/auth/navigation";

import { authShowcaseNavigation } from "../_navigation";
import { AuthShowcaseProvider } from "../_provider";

export const metadata: Metadata = { title: "Protected workspace (Auth showcase)" };

async function createProtectedMilestoneAction(title: string): Promise<ProtectedActionOutcome> {
  "use server";
  try {
    const session = await playgroundAuthorization.requirePermission("projects:write", {
      onUnauthenticated: "throw",
    });
    const cleanTitle = title.trim().slice(0, 120) || "Untitled milestone";
    return {
      ok: true,
      actor: session.user.email ?? session.user.id,
      message: `Milestone "${cleanTitle}" recorded on server by ${session.user.name ?? session.user.id} (${session.user.tenantId ?? "default"}).`,
    };
  } catch (error) {
    if (isAuthenticationError(error)) {
      return {
        ok: false,
        message: `${error.kind} (HTTP ${error.status}): ${error.message}`,
      };
    }
    return {
      ok: false,
      message: "Action could not be completed.",
    };
  }
}

export default async function ProtectedAuthShowcasePage() {
  await connection();
  const session = await playgroundAuthRuntime.requireSession({
    loginPath: "/showcase/auth/login",
    returnTo: "/showcase/auth/protected",
  });

  const filteredNav = filterNavigationByAccess(authShowcaseNavigation, session.user);

  return (
    <AuthShowcaseProvider initialSession={session}>
      <DashboardLayout
        navigation={filteredNav}
        brand={
          <DashboardBrand
            href="/showcase"
            name="Acme Security"
            logo={<BoxIcon className="size-4" />}
          />
        }
        themeSwitcher={<ThemeSwitcher />}
        userMenu={<AuthHeaderAccountSlot />}
      >
        <PageContainer className="flex flex-col gap-6">
          <PageHeader
            breadcrumbs={[
              { label: "Showcase", href: "/showcase" },
              { label: "Auth", href: "/showcase/auth" },
              { label: "Protected workspace" },
            ]}
            title="Protected workspace"
            description="Verified on the server via requireSession() before rendering. Unauthenticated visitors are redirected to /showcase/auth/login?returnTo=/showcase/auth/protected."
            actions={
              <Button asChild variant="outline" size="sm">
                <Link href="/showcase/auth">Back to auth overview</Link>
              </Button>
            }
          />

          <ContentCard
            as="h2"
            title="Server-verified identity"
            description="Rendered inside a React Server Component using the verified PublicSession."
          >
            <div
              className="flex flex-wrap items-center gap-2 text-sm"
              data-testid="protected-server-identity"
            >
              <span>Signed in as</span>
              <strong>{session.user.name}</strong>
              <Badge variant="outline">{session.user.tenantId ?? "default"}</Badge>
              {session.user.roles.map((role) => (
                <Badge key={role} variant="secondary">
                  {role}
                </Badge>
              ))}
            </div>
          </ContentCard>

          <ProtectedActionCard action={createProtectedMilestoneAction} />
        </PageContainer>
      </DashboardLayout>
    </AuthShowcaseProvider>
  );
}
