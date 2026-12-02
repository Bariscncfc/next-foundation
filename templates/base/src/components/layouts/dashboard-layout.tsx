import Link from "next/link";
import type { ReactNode } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { SidebarNav } from "@/components/layouts/sidebar-nav";
import { SkipToContent } from "@/components/shared/navigation/skip-to-content";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import type { NavGroup } from "@/types/navigation";

/** Text of the layout's chrome. Omitted entries keep their English defaults. */
export type DashboardLayoutLabels = {
  /** Accessible name of the sidebar navigation landmark. */
  navigation?: string;
  toggleSidebar?: string;
  /** Screen reader title and description of the mobile sidebar drawer. */
  sidebarTitle?: string;
  sidebarDescription?: string;
  closeSidebar?: string;
  externalLink?: string;
  /** Accessible name of a section's expand button; `{title}` is replaced by the section title. */
  submenu?: string;
  skipToContent?: string;
};

type DashboardLayoutProps = {
  /** Route content. Server Components passed here stay on the server. */
  children: ReactNode;
  navigation: readonly NavGroup[];
  /** Accessible name of the sidebar navigation landmark. */
  navigationLabel?: string;
  labels?: DashboardLayoutLabels;
  /** Sidebar header, usually a `DashboardBrand`. */
  brand?: ReactNode;
  /** Sidebar footer, for example a secondary link or a workspace switcher. */
  sidebarFooter?: ReactNode;
  breadcrumbs?: ReactNode;
  headerActions?: ReactNode;
  themeSwitcher?: ReactNode;
  userMenu?: ReactNode;
  /** Page footer content, rendered in a `<footer>` below the main content. */
  footer?: ReactNode;
  /**
   * Initial desktop sidebar state. To persist the user's choice, read the `sidebar_state` cookie
   * in the route layout and pass `cookie !== "false"`; the sidebar writes it on every toggle.
   */
  defaultSidebarOpen?: boolean;
};

/**
 * Application shell with a collapsible sidebar (icon-only when collapsed, a drawer below `md`),
 * a sticky header, and scrollable main content. Expects `TooltipProvider` from the root layout.
 */
export function DashboardLayout({
  children,
  navigation,
  navigationLabel,
  labels = {},
  brand,
  sidebarFooter,
  breadcrumbs,
  headerActions,
  themeSwitcher,
  userMenu,
  footer,
  defaultSidebarOpen = true,
}: DashboardLayoutProps) {
  return (
    <SidebarProvider defaultOpen={defaultSidebarOpen}>
      <SkipToContent>{labels.skipToContent}</SkipToContent>
      <Sidebar
        collapsible="icon"
        mobileLabels={{
          title: labels.sidebarTitle,
          description: labels.sidebarDescription,
          close: labels.closeSidebar,
        }}
      >
        {brand ? <SidebarHeader>{brand}</SidebarHeader> : null}
        <SidebarContent>
          <SidebarNav
            groups={navigation}
            label={navigationLabel ?? labels.navigation}
            externalLinkLabel={labels.externalLink}
            submenuLabel={labels.submenu}
          />
        </SidebarContent>
        {sidebarFooter ? <SidebarFooter>{sidebarFooter}</SidebarFooter> : null}
        <SidebarRail label={labels.toggleSidebar} />
      </Sidebar>
      <AppShell
        skipLink={false}
        className="min-h-svh flex-1"
        header={
          <AppHeader
            sidebarToggle={<SidebarTrigger className="-ml-1" label={labels.toggleSidebar} />}
            breadcrumbs={breadcrumbs}
            actions={headerActions}
            themeSwitcher={themeSwitcher}
            userMenu={userMenu}
          />
        }
        footer={
          footer ? (
            <footer className="border-t px-4 py-4 text-sm text-muted-foreground sm:px-6 lg:px-8">
              {footer}
            </footer>
          ) : null
        }
      >
        {children}
      </AppShell>
    </SidebarProvider>
  );
}

type DashboardBrandProps = {
  href: string;
  name: string;
  /** Square mark shown alone when the sidebar is collapsed. */
  logo: ReactNode;
  description?: string;
};

/** Sidebar brand link that collapses to its logo, with the name as a tooltip. */
export function DashboardBrand({ href, name, logo, description }: DashboardBrandProps) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton asChild size="lg" tooltip={name}>
          <Link href={href}>
            <span
              aria-hidden="true"
              className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground"
            >
              {logo}
            </span>
            <span className="grid min-w-0 flex-1 text-left leading-tight">
              <span className="truncate font-semibold">{name}</span>
              {description ? <span className="truncate text-xs">{description}</span> : null}
            </span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
