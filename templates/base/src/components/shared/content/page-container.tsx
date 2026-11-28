import type * as React from "react";

import { cn } from "@/utils/cn";

const widths = {
  sm: "max-w-3xl",
  md: "max-w-5xl",
  lg: "max-w-7xl",
  full: "max-w-none",
} as const;

export type PageContainerWidth = keyof typeof widths;

type PageContainerProps = React.ComponentProps<"div"> & {
  /** Maximum content width. `full` spans the available width. */
  width?: PageContainerWidth;
  /** Vertical page spacing. Horizontal gutters are always applied. */
  padded?: boolean;
};

/** Centers page content with responsive gutters and a consistent maximum width. */
export function PageContainer({
  width = "lg",
  padded = true,
  className,
  ...props
}: PageContainerProps) {
  return (
    <div
      data-slot="page-container"
      className={cn(
        "mx-auto w-full min-w-0 px-4 sm:px-6 lg:px-8",
        widths[width],
        padded && "py-6 sm:py-8",
        className,
      )}
      {...props}
    />
  );
}
