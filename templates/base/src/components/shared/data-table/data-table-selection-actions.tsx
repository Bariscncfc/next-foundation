import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export interface DataTableSelectionActionsProps {
  readonly selectedCount: number;
  readonly onClear: () => void;
  /** Bulk action buttons for the selected rows. */
  readonly children?: ReactNode;
  readonly formatSummary?: (count: number) => string;
  readonly clearLabel?: string;
  readonly className?: string;
}

const defaultSummary = (count: number) =>
  `${count} ${count === 1 ? "row" : "rows"} selected on this page`;

export function DataTableSelectionActions({
  selectedCount,
  onClear,
  children,
  formatSummary = defaultSummary,
  clearLabel = "Clear selection",
  className,
}: DataTableSelectionActionsProps) {
  return (
    <div className={cn(selectedCount === 0 && "sr-only")}>
      <p aria-live="polite" className="sr-only">
        {selectedCount > 0 ? formatSummary(selectedCount) : ""}
      </p>
      {selectedCount > 0 ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm",
            className,
          )}
        >
          <span aria-hidden="true" className="font-medium">
            {formatSummary(selectedCount)}
          </span>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            {children}
            <Button type="button" variant="ghost" size="sm" onClick={onClear}>
              {clearLabel}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
