import type { ReactNode } from "react";

import { AppHeader } from "@/components/layouts/app-header";
import { AppShell } from "@/components/layouts/app-shell";
import { PublicMobileNav, PublicNav } from "@/components/layouts/public-nav";
import { PageContainer, type PageContainerWidth } from "@/components/shared/content/page-container";
import type { NavLink } from "@/types/navigation";

/** Text of the layout's navigation chrome. Omitted entries keep their English defaults. */
export type PublicLayoutLabels = {
  /** Accessible name of the navigation landmarks. */
  navigation?: string;
  /** Mobile drawer heading. */
  menu?: string;
  openMenu?: string;
  menuDescription?: string;
  closeMenu?: string;
  externalLink?: string;
  skipToContent?: string;
};

type PublicLayoutProps = {
  /** Route content. Server Components passed here stay on the server. */
  children: ReactNode;
  /** Logo or site name, usually a link to the home page. */
  brand: ReactNode;
  /** Top-level links: a horizontal bar from `md` up, a drawer below. */
  navigation?: readonly NavLink[];
  navigationLabel?: string;
  labels?: PublicLayoutLabels;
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
  navigationLabel,
  labels = {},
  actions,
  mobileMenuFooter,
  footer,
  width = "lg",
}: PublicLayoutProps) {
  const hasNavigation = navigation !== undefined && navigation.length > 0;
  const landmarkLabel = navigationLabel ?? labels.navigation;

  return (
    <AppShell
      skipLinkLabel={labels.skipToContent}
      header={
        <AppHeader
          width={width}
          mobileMenuTrigger={
            hasNavigation ? (
              <PublicMobileNav
                items={navigation}
                label={landmarkLabel}
                title={labels.menu}
                openLabel={labels.openMenu}
                description={labels.menuDescription}
                closeLabel={labels.closeMenu}
                externalLinkLabel={labels.externalLink}
              >
                {mobileMenuFooter}
              </PublicMobileNav>
            ) : null
          }
          brand={brand}
          navigation={
            hasNavigation ? (
              <PublicNav
                items={navigation}
                label={landmarkLabel}
                externalLinkLabel={labels.externalLink}
              />
            ) : null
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
