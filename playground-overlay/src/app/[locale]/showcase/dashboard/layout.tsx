import { ArrowLeftIcon, BoxIcon, CircleHelpIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { LanguageSwitcher } from "@/components/shared/language-switcher";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { layoutLabels, themeSwitcherLabels } from "@/i18n/labels";
import { Link, localizeHref } from "@/i18n/navigation";
import { localizeNavGroups } from "@/i18n/navigation.layouts";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { DashboardBreadcrumbs } from "../_components/dashboard-breadcrumbs";
import { DemoUserMenu } from "../_components/demo-user-menu";
import { dashboardBase, dashboardNavigation } from "../_data/demo";

export const metadata: Metadata = {
  title: { default: "Dashboard layout", template: "%s | Dashboard layout" },
};

export default async function ShowcaseDashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  const locale = await resolveRequestLocale(params);
  // Persisted sidebar preference, written by SidebarProvider on every toggle.
  const sidebarState = (await cookies()).get("sidebar_state")?.value;
  const [tNavigation, tCommon] = await Promise.all([
    getTranslations("navigation"),
    getTranslations("common"),
  ]);

  return (
    <DashboardLayout
      defaultSidebarOpen={sidebarState !== "false"}
      // The layout is locale-agnostic: it receives final hrefs and translated chrome labels.
      navigation={localizeNavGroups(dashboardNavigation, locale)}
      labels={layoutLabels(tNavigation)}
      brand={
        <DashboardBrand
          href={localizeHref(dashboardBase, locale)}
          name="Acme Workspace"
          description="Playground demo"
          logo={<BoxIcon className="size-4" />}
        />
      }
      sidebarFooter={
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="All showcases">
              <Link href="/showcase">
                <ArrowLeftIcon aria-hidden="true" />
                <span>All showcases</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      }
      breadcrumbs={<DashboardBreadcrumbs />}
      headerActions={
        <>
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href={`${dashboardBase}/projects`}>
              <PlusIcon aria-hidden="true" />
              New project
            </Link>
          </Button>
          <Button asChild variant="ghost" size="icon" aria-label="Help">
            <a href="https://nextjs.org/docs" target="_blank" rel="noopener noreferrer">
              <CircleHelpIcon aria-hidden="true" />
            </a>
          </Button>
          <LanguageSwitcher compact />
        </>
      }
      themeSwitcher={<ThemeSwitcher labels={themeSwitcherLabels(tCommon)} />}
      userMenu={<DemoUserMenu />}
      footer={<p>Playground demonstration. Static data only.</p>}
    >
      {children}
    </DashboardLayout>
  );
}
