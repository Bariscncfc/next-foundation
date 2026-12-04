import type * as React from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/utils/cn";

type ContentCardProps = Omit<React.ComponentProps<typeof Card>, "title"> & {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Header action, aligned with the title (for example a menu or a link). */
  action?: React.ReactNode;
  footer?: React.ReactNode;
  /** Heading element for the title (`h1` when the card is the page, as on sign-in pages). */
  as?: "h1" | "h2" | "h3" | "h4";
  contentClassName?: string;
};

/**
 * A titled content panel composed from the Card primitives. Use `Card` directly for layouts this
 * pattern does not cover.
 */
export function ContentCard({
  title,
  description,
  action,
  footer,
  as: Heading = "h2",
  contentClassName,
  children,
  ...props
}: ContentCardProps) {
  const hasHeader = title !== undefined || description !== undefined || action !== undefined;

  return (
    <Card {...props}>
      {hasHeader ? (
        <CardHeader>
          {title !== undefined ? (
            <CardTitle>
              <Heading className="wrap-break-word">{title}</Heading>
            </CardTitle>
          ) : null}
          {description !== undefined ? <CardDescription>{description}</CardDescription> : null}
          {action !== undefined ? <CardAction>{action}</CardAction> : null}
        </CardHeader>
      ) : null}
      {children !== undefined ? (
        <CardContent className={cn(contentClassName)}>{children}</CardContent>
      ) : null}
      {footer !== undefined ? <CardFooter className="gap-2">{footer}</CardFooter> : null}
    </Card>
  );
}
