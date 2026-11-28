import type * as React from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/utils/cn";

type PageSkeletonProps = React.ComponentProps<"div"> & {
  label?: string;
  /** Number of card placeholders in the grid (0 to omit the grid). */
  cards?: number;
  /** Number of row placeholders below the grid (0 to omit the list). */
  rows?: number;
};

/** Placeholder for a page header, a card grid, and a list, for route `loading.tsx` files. */
export function PageSkeleton({
  label = "Loading page…",
  cards = 3,
  rows = 4,
  className,
  ...props
}: PageSkeletonProps) {
  return (
    <div
      role="status"
      data-slot="page-skeleton"
      className={cn("flex w-full flex-col gap-8", className)}
      {...props}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-3">
        <Skeleton className="h-8 w-2/3 max-w-xs" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      {cards > 0 ? (
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: cards }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : null}
      {rows > 0 ? (
        <div aria-hidden="true" className="flex flex-col gap-2">
          {Array.from({ length: rows }, (_, index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : null}
    </div>
  );
}
