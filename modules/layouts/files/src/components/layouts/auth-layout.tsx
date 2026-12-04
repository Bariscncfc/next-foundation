import type { ReactNode } from "react";

import { AppShell } from "@/components/layouts/app-shell";
import { cn } from "@/utils/cn";

const widths = {
  sm: "max-w-sm",
  md: "max-w-md",
} as const;

type AuthLayoutProps = {
  /** The page content, for example a sign-in card. This layout renders no form itself. */
  children: ReactNode;
  /** Logo or product name in the top corner. */
  brand?: ReactNode;
  /**
   * Supplementary panel (illustration, testimonial, product summary). When set, the layout splits
   * into two columns from the `lg` breakpoint; the panel is hidden on smaller screens, so it must
   * not contain information the page needs.
   */
  aside?: ReactNode;
  /** Side of the panel in the split layout. The main content stays first in reading order. */
  asidePosition?: "start" | "end";
  /** Footer content such as legal links. */
  footer?: ReactNode;
  /** Maximum width of the content column. */
  width?: keyof typeof widths;
};

/** Presentational shell for sign-in, sign-up, and recovery pages: centered or split screen. */
export function AuthLayout({
  children,
  brand,
  aside,
  asidePosition = "end",
  footer,
  width = "sm",
}: AuthLayoutProps) {
  const shell = (
    <AppShell
      header={
        brand ? (
          <header className="flex h-16 shrink-0 items-center px-4 sm:px-6">{brand}</header>
        ) : null
      }
      footer={
        footer ? (
          <footer className="px-4 py-6 text-center text-sm text-muted-foreground sm:px-6">
            {footer}
          </footer>
        ) : null
      }
      mainClassName="flex items-center justify-center px-4 py-10 sm:px-6"
    >
      <div className={cn("w-full", widths[width])}>{children}</div>
    </AppShell>
  );

  if (!aside) return shell;

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      {shell}
      <aside
        className={cn(
          "relative hidden min-w-0 flex-col justify-center gap-6 overflow-hidden bg-muted p-10 lg:flex",
          asidePosition === "start" && "lg:order-first",
        )}
      >
        {aside}
      </aside>
    </div>
  );
}
