import type * as React from "react";

import { cn } from "@/utils/cn";

type SectionHeaderProps = Omit<React.ComponentProps<"div">, "title"> & {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Heading element; keep the document outline (`h2` below the page `h1`). */
  as?: "h2" | "h3" | "h4";
  /** Id for the heading, for `aria-labelledby` on the surrounding `<section>`. */
  headingId?: string;
};

export function SectionHeader({
  title,
  description,
  actions,
  as: Heading = "h2",
  headingId,
  className,
  ...props
}: SectionHeaderProps) {
  return (
    <div
      data-slot="section-header"
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          id={headingId}
          className="font-heading text-lg font-semibold tracking-tight text-balance wrap-break-word"
        >
          {title}
        </Heading>
        {description ? (
          <p className="text-sm text-pretty text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
