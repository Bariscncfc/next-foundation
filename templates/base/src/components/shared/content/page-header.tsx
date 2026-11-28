import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type * as React from "react";

import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import type { BreadcrumbEntry } from "@/types/navigation";
import { cn } from "@/utils/cn";

type PageHeaderProps = Omit<React.ComponentProps<"div">, "title"> & {
  /** The page title, rendered as the page's only `<h1>`. */
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: readonly BreadcrumbEntry[];
  /** Back link shown above the title, for detail pages. */
  back?: { href: string; label: string };
  /** Page-level actions. They wrap below the title on small screens. */
  actions?: React.ReactNode;
};

export function PageHeader({
  title,
  description,
  breadcrumbs,
  back,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <div data-slot="page-header" className={cn("flex flex-col gap-4", className)} {...props}>
      {back ? (
        <Link
          href={back.href}
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "-ml-2.5 w-fit text-muted-foreground",
          )}
        >
          <ArrowLeftIcon aria-hidden="true" />
          {back.label}
        </Link>
      ) : null}
      {breadcrumbs ? <Breadcrumbs items={breadcrumbs} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance wrap-break-word sm:text-3xl">
            {title}
          </h1>
          {description ? (
            <p className="max-w-3xl text-sm text-pretty text-muted-foreground sm:text-base">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
