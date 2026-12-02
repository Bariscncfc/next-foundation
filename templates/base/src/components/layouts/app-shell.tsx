import type { ReactNode } from "react";

import { MAIN_CONTENT_ID, SkipToContent } from "@/components/shared/navigation/skip-to-content";
import { cn } from "@/utils/cn";

type AppShellProps = {
  children: ReactNode;
  /** Rendered before `<main>`; it should contain the page `<header>` landmark (see `AppHeader`). */
  header?: ReactNode;
  /** Rendered after `<main>`; it should contain the page `<footer>` landmark. */
  footer?: ReactNode;
  /** Render a skip link as the first focusable element. Disable it when a parent renders one. */
  skipLink?: boolean;
  /** Text of the skip link. */
  skipLinkLabel?: string;
  /** Id of the main landmark, targeted by the skip link. */
  mainId?: string;
  className?: string;
  mainClassName?: string;
};

/**
 * Full-height page frame: skip link, optional header, the single `<main>` landmark, and optional
 * footer. The other layouts build on it; use it directly for minimal pages.
 */
export function AppShell({
  children,
  header,
  footer,
  skipLink = true,
  skipLinkLabel,
  mainId = MAIN_CONTENT_ID,
  className,
  mainClassName,
}: AppShellProps) {
  return (
    <div data-slot="app-shell" className={cn("flex min-h-dvh min-w-0 flex-col", className)}>
      {skipLink ? <SkipToContent targetId={mainId}>{skipLinkLabel}</SkipToContent> : null}
      {header}
      {/* tabIndex lets the skip link move focus here; focus is programmatic only, so no outline. */}
      <main id={mainId} tabIndex={-1} className={cn("min-w-0 flex-1 outline-none", mainClassName)}>
        {children}
      </main>
      {footer}
    </div>
  );
}
