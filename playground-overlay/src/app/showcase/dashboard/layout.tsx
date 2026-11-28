import { ArrowLeftIcon, BoxIcon, CircleHelpIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

import { DashboardBreadcrumbs } from "../_components/dashboard-breadcrumbs";
import { DemoUserMenu } from "../_components/demo-user-menu";
import { dashboardBase, dashboardNavigation } from "../_data/demo";

export const metadata: Metadata = {
  title: { default: "Dashboard layout", template: "%s | Dashboard layout" },
};

export default async function ShowcaseDashboardLayout({ children }: { children: ReactNode }) {
  // Persisted sidebar preference, written by SidebarProvider on every toggle.
  const sidebarState = (await cookies()).get("sidebar_state")?.value;

  return (
    <DashboardLayout
      defaultSidebarOpen={sidebarState !== "false"}
      navigation={dashboardNavigation}
      brand={
        <DashboardBrand
          href={dashboardBase}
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
        </>
      }
      themeSwitcher={<ThemeSwitcher />}
      userMenu={<DemoUserMenu />}
      footer={<p>Playground demonstration. Static data only.</p>}
    >
      {children}
    </DashboardLayout>
  );
}
