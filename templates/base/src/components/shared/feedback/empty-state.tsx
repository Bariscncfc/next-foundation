import type * as React from "react";

import { cn } from "@/utils/cn";

export type EmptyStateProps = Omit<React.ComponentProps<"div">, "title"> & {
  /** Decorative icon (hidden from assistive technology). */
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons or links that resolve the state, such as "Create project". */
  action?: React.ReactNode;
  /** Heading element; keep the document outline (`h1` when the state is the whole page). */
  as?: "h1" | "h2" | "h3" | "h4";
  /** Dashed outline around the panel. */
  bordered?: boolean;
};

/** Centered message for "nothing here yet" and other non-error states. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  as: Heading = "h2",
  bordered = true,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex w-full min-w-0 flex-col items-center justify-center gap-4 rounded-xl px-6 py-12 text-center",
        bordered && "border border-dashed",
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg:not([class*='size-'])]:size-6"
        >
          {icon}
        </div>
      ) : null}
      <div className="flex max-w-md flex-col gap-1.5">
        <Heading className="font-heading text-lg font-semibold tracking-tight text-balance wrap-break-word">
          {title}
        </Heading>
        {description ? (
          <div className="text-sm text-pretty text-muted-foreground">{description}</div>
        ) : null}
      </div>
      {children}
      {action ? (
        <div className="flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
