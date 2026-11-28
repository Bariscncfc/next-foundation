import type * as React from "react";

import { cn } from "@/utils/cn";

type LoadingStateProps = React.ComponentProps<"div"> & {
  /** Announced to assistive technology; visible when `showLabel` is set. */
  label?: string;
  showLabel?: boolean;
};

/** Spinner with a polite status announcement. The spinner stops when reduced motion is requested. */
export function LoadingState({
  label = "Loading…",
  showLabel = false,
  className,
  ...props
}: LoadingStateProps) {
  return (
    <div
      role="status"
      data-slot="loading-state"
      className={cn("flex flex-col items-center justify-center gap-3 py-12", className)}
      {...props}
    >
      <span
        aria-hidden="true"
        className="size-6 animate-spin rounded-full border-2 border-muted border-t-foreground motion-reduce:animate-none"
      />
      <span className={showLabel ? "text-sm text-muted-foreground" : "sr-only"}>{label}</span>
    </div>
  );
}
