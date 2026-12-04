import type { ReactNode } from "react";

import { PageContainer, type PageContainerWidth } from "@/components/shared/content/page-container";
import { cn } from "@/utils/cn";

type AppHeaderProps = {
  /** Opens the mobile navigation drawer. Hide it from `md` up (`md:hidden`). */
  mobileMenuTrigger?: ReactNode;
  /** Expands or collapses the sidebar (for example `SidebarTrigger`). */
  sidebarToggle?: ReactNode;
  brand?: ReactNode;
  /** Desktop navigation links. Hide them below `md` when a mobile menu is provided. */
  navigation?: ReactNode;
  breadcrumbs?: ReactNode;
  /** Page or application actions, placed before the theme switcher and user menu. */
  actions?: ReactNode;
  themeSwitcher?: ReactNode;
  userMenu?: ReactNode;
  /** Maximum width of the header content; `full` for application shells. */
  width?: PageContainerWidth;
  className?: string;
};

/**
 * Sticky `<header>` landmark with optional slots. Every slot may be omitted. The middle region
 * shrinks first, so long breadcrumbs truncate before the actions are squeezed.
 */
export function AppHeader({
  mobileMenuTrigger,
  sidebarToggle,
  brand,
  navigation,
  breadcrumbs,
  actions,
  themeSwitcher,
  userMenu,
  width = "full",
  className,
}: AppHeaderProps) {
  const hasToggles = Boolean(mobileMenuTrigger || sidebarToggle);
  const hasEnd = Boolean(actions || themeSwitcher || userMenu);

  return (
    <header
      data-slot="app-header"
      className={cn(
        "sticky top-0 z-30 shrink-0 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80",
        className,
      )}
    >
      <PageContainer width={width} padded={false} className="flex h-14 items-center gap-2 sm:gap-3">
        {hasToggles ? (
          <div className="flex shrink-0 items-center gap-1">
            {mobileMenuTrigger}
            {sidebarToggle}
          </div>
        ) : null}
        {hasToggles && breadcrumbs && !brand ? (
          <div aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
        ) : null}
        {brand ? <div className="flex min-w-0 shrink-0 items-center">{brand}</div> : null}
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {navigation}
          {breadcrumbs}
        </div>
        {hasEnd ? (
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {actions}
            {themeSwitcher}
            {userMenu}
          </div>
        ) : null}
      </PageContainer>
    </header>
  );
}
