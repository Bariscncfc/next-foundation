import Link from "next/link";
import { Fragment } from "react";

import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { BreadcrumbEntry } from "@/types/navigation";
import { cn } from "@/utils/cn";

type BreadcrumbsProps = {
  /**
   * Trail from the top level to the current page, with labels chosen by the caller. The last item
   * is the current page. Resolve dynamic segments (ids, slugs) to readable labels before passing.
   */
  items: readonly BreadcrumbEntry[];
  /** Accessible name of the navigation landmark. */
  label?: string;
  /** Below the `md` breakpoint, show only the first and last items with an ellipsis between. */
  collapseOnMobile?: boolean;
  className?: string;
};

const labelClassName = "block max-w-48 truncate";

export function Breadcrumbs({
  items,
  label = "Breadcrumb",
  collapseOnMobile = true,
  className,
}: BreadcrumbsProps) {
  if (items.length === 0) return null;
  const lastIndex = items.length - 1;
  const collapses = collapseOnMobile && items.length > 2;

  return (
    <Breadcrumb aria-label={label} className={cn("min-w-0", className)}>
      <BreadcrumbList className="flex-nowrap sm:gap-2">
        {items.map((item, index) => {
          const isCurrent = index === lastIndex;
          const hiddenOnMobile = collapses && index > 0 && !isCurrent;

          return (
            <Fragment key={`${index}:${item.label}`}>
              {index > 0 ? (
                <BreadcrumbSeparator className={cn(hiddenOnMobile && "hidden md:block")} />
              ) : null}
              <BreadcrumbItem className={cn("min-w-0", hiddenOnMobile && "hidden md:inline-flex")}>
                {isCurrent ? (
                  <BreadcrumbPage className={labelClassName}>{item.label}</BreadcrumbPage>
                ) : item.href ? (
                  <BreadcrumbLink asChild className={labelClassName}>
                    <Link href={item.href}>{item.label}</Link>
                  </BreadcrumbLink>
                ) : (
                  <span className={labelClassName}>{item.label}</span>
                )}
              </BreadcrumbItem>
              {collapses && index === 0 ? (
                <>
                  <BreadcrumbSeparator className="md:hidden" />
                  <BreadcrumbItem className="md:hidden">
                    <BreadcrumbEllipsis />
                  </BreadcrumbItem>
                </>
              ) : null}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
