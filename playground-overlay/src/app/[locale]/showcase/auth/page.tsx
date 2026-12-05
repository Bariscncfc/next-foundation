import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { PageContainer } from "@/components/shared/content/page-container";
import { PageHeader } from "@/components/shared/content/page-header";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { AuthHeaderAccountSlot, AuthShowcaseConsole } from "@/features/auth-showcase";
import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { localizeHref } from "@/i18n/navigation";
import { localizeBreadcrumbs, localizeNavGroups } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { filterNavigationByAccess } from "@/lib/auth/navigation";

import { authShowcaseNavigation } from "./_navigation";
import { AuthShowcaseProvider } from "./_provider";

export const metadata: Metadata = { title: "Authentication & authorization showcase" };

export default async function AuthShowcasePage({ params }: { params: LocaleParams }) {
  const locale = await resolveRequestLocale(params);
  await connection();
  const bootstrap = await playgroundAuthRuntime.getClientAuthBootstrap();
  const filteredNav = filterNavigationByAccess(
    authShowcaseNavigation,
    bootstrap.initialSession?.user,
  );

  return (
    <AuthShowcaseProvider
      initialSession={bootstrap.initialSession}
      initialError={bootstrap.initialError}
      needsInitialRefresh={bootstrap.needsRefresh}
    >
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
                { label: "Authentication & Authorization" },
              ],
              locale,
            )}
            title="Authentication & Authorization"
            description="Playground-only demonstration of server-mediated sessions, AES-256-GCM HttpOnly cookies, single-flight refresh rotation, RBAC, permission-filtered navigation, and user-isolated TanStack Query caches."
          />
          <AuthShowcaseConsole />
        </PageContainer>
      </DashboardLayout>
    </AuthShowcaseProvider>
  );
}
