import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export interface DataTableToolbarProps {
  /** Search and filter controls. */
  readonly children?: ReactNode;
  /** Controls aligned to the end, such as column visibility or a create button. */
  readonly actions?: ReactNode;
  /** Shows the reset button when filters differ from their defaults. */
  readonly isFiltered?: boolean;
  readonly onReset?: () => void;
  readonly resetLabel?: string;
  readonly className?: string;
}

export function DataTableToolbar({
  children,
  actions,
  isFiltered = false,
  onReset,
  resetLabel = "Reset filters",
  className,
}: DataTableToolbarProps) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", className)}>
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {children}
        {isFiltered && onReset ? (
          <Button type="button" variant="ghost" size="sm" onClick={onReset}>
            {resetLabel}
            <XIcon aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
