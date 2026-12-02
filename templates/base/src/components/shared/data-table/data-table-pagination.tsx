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

export interface DataTablePaginationLabels {
  /** Accessible name of the pagination landmark. */
  readonly label: string;
  readonly noRows: string;
  readonly range: (from: number, to: number) => string;
  readonly rangeOfTotal: (from: number, to: number, total: number) => string;
  readonly rowsPerPage: string;
  readonly page: (page: number) => string;
  readonly pageOfTotal: (page: number, pageCount: number) => string;
  readonly first: string;
  readonly previous: string;
  readonly next: string;
  readonly last: string;
}

export const DEFAULT_PAGINATION_LABELS: DataTablePaginationLabels = {
  label: "Pagination",
  noRows: "No rows",
  range: (from, to) => `Showing ${from}–${to}`,
  rangeOfTotal: (from, to, total) => `Showing ${from}–${to} of ${total}`,
  rowsPerPage: "Rows per page",
  page: (page) => `Page ${page}`,
  pageOfTotal: (page, pageCount) => `Page ${page} of ${pageCount}`,
  first: "First page",
  previous: "Previous page",
  next: "Next page",
  last: "Last page",
};

export interface DataTablePaginationProps<TData extends RowData> {
  readonly table: Table<TData>;
  /** Server mode: what the backend reported. Omit in client mode (the table counts its rows). */
  readonly serverPagination?: ServerPaginationInfo;
  readonly pageSizeOptions?: readonly number[];
  /** Overrides for the default English text, for example localized labels. */
  readonly labels?: Partial<DataTablePaginationLabels>;
  readonly className?: string;
}

// First/Last and "of N" appear only when the total is known. With an unknown total the table moves
// one page at a time and never invents a page count.
export function DataTablePagination<TData extends RowData>({
  table,
  serverPagination,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  labels,
  className,
}: DataTablePaginationProps<TData>) {
  const pageSizeId = useId();
  const text = { ...DEFAULT_PAGINATION_LABELS, ...labels };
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
  if (range === undefined) summary = text.noRows;
  else if (totalKnown) summary = text.rangeOfTotal(range.from, range.to, totalRows);
  else summary = text.range(range.from, range.to);

  return (
    <nav
      aria-label={text.label}
      className={cn("flex flex-wrap items-center justify-between gap-3 text-sm", className)}
    >
      <p aria-live="polite" className="text-muted-foreground">
        {summary}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span id={pageSizeId} className="text-muted-foreground">
            {text.rowsPerPage}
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
            ? text.pageOfTotal(pageCount === 0 ? 0 : pageIndex + 1, pageCount)
            : text.page(pageIndex + 1)}
        </span>
        <div className="flex items-center gap-1">
          {totalKnown ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label={text.first}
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
            aria-label={text.previous}
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={text.next}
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
              aria-label={text.last}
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
