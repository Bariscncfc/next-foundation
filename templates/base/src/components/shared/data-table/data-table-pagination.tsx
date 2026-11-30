"use client";
"use no memo";

import type { RowData, Table } from "@tanstack/react-table";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getPageRowRange } from "@/lib/data-table/state";
import type { ServerPaginationInfo } from "@/lib/data-table/types";
import { cn } from "@/utils/cn";

export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export interface DataTablePaginationProps<TData extends RowData> {
  readonly table: Table<TData>;
  /** Server mode: what the backend reported. Omit in client mode (the table counts its rows). */
  readonly serverPagination?: ServerPaginationInfo;
  readonly pageSizeOptions?: readonly number[];
  readonly className?: string;
}

// First/Last and "of N" appear only when the total is known. With an unknown total the table moves
// one page at a time and never invents a page count.
export function DataTablePagination<TData extends RowData>({
  table,
  serverPagination,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className,
}: DataTablePaginationProps<TData>) {
  const pageSizeId = useId();
  const { pageIndex, pageSize } = table.getState().pagination;
  const totalRows =
    serverPagination === undefined
      ? table.getRowCount()
      : serverPagination.kind === "total"
        ? serverPagination.totalRows
        : undefined;
  const totalKnown = totalRows !== undefined;
  const pageCount = table.getPageCount();
  const range = getPageRowRange(pageIndex, pageSize, table.getRowModel().rows.length);
  const options = pageSizeOptions.includes(pageSize)
    ? pageSizeOptions
    : [...pageSizeOptions, pageSize].sort((a, b) => a - b);

  let summary: string;
  if (range === undefined) summary = "No rows";
  else if (totalKnown) summary = `Showing ${range.from}–${range.to} of ${totalRows}`;
  else summary = `Showing ${range.from}–${range.to}`;

  return (
    <nav
      aria-label="Pagination"
      className={cn("flex flex-wrap items-center justify-between gap-3 text-sm", className)}
    >
      <p aria-live="polite" className="text-muted-foreground">
        {summary}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span id={pageSizeId} className="text-muted-foreground">
            Rows per page
          </span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              const next = options.find((option) => String(option) === value);
              if (next !== undefined) table.setPageSize(next);
            }}
          >
            <SelectTrigger size="sm" aria-labelledby={pageSizeId} className="w-18">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-muted-foreground">
          {totalKnown
            ? `Page ${pageCount === 0 ? 0 : pageIndex + 1} of ${pageCount}`
            : `Page ${pageIndex + 1}`}
        </span>
        <div className="flex items-center gap-1">
          {totalKnown ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="First page"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.firstPage()}
            >
              <ChevronsLeftIcon aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
          {totalKnown ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Last page"
              disabled={!table.getCanNextPage()}
              onClick={() => table.lastPage()}
            >
              <ChevronsRightIcon aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
