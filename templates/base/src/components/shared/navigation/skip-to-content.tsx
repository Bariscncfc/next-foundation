import type { ReactNode } from "react";

import { cn } from "@/utils/cn";

/** Default id of the main landmark rendered by `AppShell`. */
export const MAIN_CONTENT_ID = "main-content";

type SkipToContentProps = {
  /** Id of the element that receives focus (it needs `tabIndex={-1}` unless it is focusable). */
  targetId?: string;
  children?: ReactNode;
  className?: string;
};

/**
 * Visually hidden link that becomes visible on keyboard focus and jumps past repeated navigation.
 * Render it as the first focusable element of the page.
 */
export function SkipToContent({
  targetId = MAIN_CONTENT_ID,
  children = "Skip to main content",
  className,
}: SkipToContentProps) {
  return (
    <a
      href={`#${targetId}`}
      className={cn(
        "sr-only rounded-md bg-background px-4 py-2 text-sm font-medium text-foreground shadow-lg outline-none focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:ring-3 focus-visible:ring-ring",
        className,
      )}
    >
      {children}
    </a>
  );
}
