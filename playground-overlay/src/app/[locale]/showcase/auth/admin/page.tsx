import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { ContentCard } from "@/components/shared/content/content-card";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { ForbiddenState } from "@/components/shared/feedback/forbidden-state";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthHeaderAccountSlot } from "@/features/auth-showcase";
import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs, localizeNavGroups } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { filterNavigationByAccess } from "@/lib/auth/navigation";
import { protectAuthorizedPage } from "@/lib/auth/server/route-access";

import { authShowcaseNavigation } from "../_navigation";
import { AuthShowcaseProvider } from "../_provider";

export const metadata: Metadata = { title: "Admin audit console (Auth showcase)" };

export default async function AdminAuthShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  await connection();
  const access = await protectAuthorizedPage(
    {
      roles: ["admin"],
      permissions: ["audit:read"],
    },
    {
      loginPath: localizeHref("/showcase/auth/login", locale),
      returnTo: localizeHref("/showcase/auth/admin", locale),
      sessionRequirement: playgroundAuthRuntime.requireSession,
    },
  );

  const filteredNav = filterNavigationByAccess(authShowcaseNavigation, access.session.user);

  return (
    <AuthShowcaseProvider initialSession={access.session}>
      <DashboardLayout
        navigation={localizeNavGroups(filteredNav, locale)}
        brand={
          <DashboardBrand
            href={localizeHref("/showcase", locale)}
            name="Acme Security"
            logo={<BoxIcon className="size-4" />}
          />
        }
        themeSwitcher={<ThemeSwitcher />}
        userMenu={<AuthHeaderAccountSlot />}
      >
        <PageContainer className="flex flex-col gap-6">
          <PageHeader
            breadcrumbs={localizeBreadcrumbs(
              [
                { label: "Showcase", href: "/showcase" },
                { label: "Auth", href: "/showcase/auth" },
                { label: "Admin audit console" },
              ],
              locale,
            )}
            title="Admin audit console"
            description="Protected on the server by protectAuthorizedPage({ roles: ['admin'], permissions: ['audit:read'] })."
          />

          {access.status === "forbidden" ? (
            <div data-testid="admin-forbidden-state">
              <ForbiddenState
                title="Administrator permission required (403)"
                description={`Signed in as ${access.session.user.name ?? access.session.user.id}, who lacks the admin role and audit:read permission. Authenticated users see this ForbiddenState without redirecting to login.`}
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/showcase/auth">Return to auth overview</Link>
                  </Button>
                }
              />
            </div>
          ) : (
            <ContentCard
              as="h2"
              title="Organization security audit log"
              description="Rendered on the server exclusively after verifying both role='admin' and permission='audit:read'."
            >
              <div className="flex flex-col gap-3 text-sm" data-testid="admin-authorized-content">
                <div className="flex items-center gap-2">
                  <Badge>audit:read verified</Badge>
                  <span className="text-muted-foreground">
                    Active administrator: {access.session.user.name} ({access.session.user.email})
                  </span>
                </div>
                <ul className="flex flex-col gap-2 rounded-md border p-3 font-mono text-xs">
                  <li>[AUDIT] Session encryption policy: AES-256-GCM + HKDF-SHA256 active</li>
                  <li>[AUDIT] Single-flight token rotation coordinator healthy</li>
                  <li>[AUDIT] CSRF Origin + Fetch-Metadata enforcement enabled</li>
                </ul>
              </div>
            </ContentCard>
          )}
        </PageContainer>
      </DashboardLayout>
    </AuthShowcaseProvider>
  );
}
