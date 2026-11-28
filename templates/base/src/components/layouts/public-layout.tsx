import type { ReactNode } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { PublicMobileNav, PublicNav } from "@/components/layouts/public-nav";
import { PageContainer, type PageContainerWidth } from "@/components/shared/content/page-container";
import type { NavLink } from "@/types/navigation";

type PublicLayoutProps = {
  /** Route content. Server Components passed here stay on the server. */
  children: ReactNode;
  /** Logo or site name, usually a link to the home page. */
  brand: ReactNode;
  /** Top-level links: a horizontal bar from `md` up, a drawer below. */
  navigation?: readonly NavLink[];
  navigationLabel?: string;
  /** Header actions such as a call to action or the theme switcher. */
  actions?: ReactNode;
  /** Extra content at the bottom of the mobile drawer. */
  mobileMenuFooter?: ReactNode;
  /** Footer content, rendered in a `<footer>` with the same width as the header. */
  footer?: ReactNode;
  /** Maximum width of the header and footer content. Pages set their own width. */
  width?: PageContainerWidth;
};

/** Website shell: header with responsive navigation, main content, and footer. */
export function PublicLayout({
  children,
  brand,
  navigation,
  navigationLabel = "Main",
  actions,
  mobileMenuFooter,
  footer,
  width = "lg",
}: PublicLayoutProps) {
  const hasNavigation = navigation !== undefined && navigation.length > 0;

  return (
    <AppShell
      header={
        <AppHeader
          width={width}
          mobileMenuTrigger={
            hasNavigation ? (
              <PublicMobileNav items={navigation} label={navigationLabel}>
                {mobileMenuFooter}
              </PublicMobileNav>
            ) : null
          }
          brand={brand}
          navigation={
            hasNavigation ? <PublicNav items={navigation} label={navigationLabel} /> : null
          }
          actions={actions}
        />
      }
      footer={
        footer ? (
          <footer className="border-t">
            <PageContainer width={width} className="text-sm text-muted-foreground">
              {footer}
            </PageContainer>
          </footer>
        ) : null
      }
    >
      {children}
    </AppShell>
  );
}
