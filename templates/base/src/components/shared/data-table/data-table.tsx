"use client";
"use no memo";

import {
  type Column,
  flexRender,
  type RowData,
  type Table as TableInstance,
} from "@tanstack/react-table";
import type { ReactNode } from "react";

import { DataTableSkeletonRows } from "@/components/shared/data-table/data-table-skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/utils/cn";

export type DataTableStatus = "pending" | "error" | "success";

export interface DataTableProps<TData extends RowData> {
  readonly table: TableInstance<TData>;
  /** Accessible name of the table, rendered as a visually hidden caption. */
  readonly caption: string;
  /** `pending`: no data yet (skeleton rows). `error`: no usable data (the error slot). */
  readonly status?: DataTableStatus;
  /** A request is in flight while the current rows stay visible (page change, refetch). */
  readonly isFetching?: boolean;
  /** Shown when there are no rows. Pass a "no matches" variant when filters are active. */
  readonly emptyState?: ReactNode;
  readonly errorState?: ReactNode;
  readonly skeletonRows?: number;
  readonly loadingLabel?: string;
  readonly className?: string;
}

function ariaSort<TData extends RowData>(
  column: Column<TData>,
): "ascending" | "descending" | "none" | undefined {
  if (!column.getCanSort()) return undefined;
  const sorted = column.getIsSorted();
  return sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none";
}

/**
 * Renders a TanStack Table instance with the template's table primitives. It knows nothing about
 * where rows come from, how they are fetched, or who may act on them.
 */
export function DataTable<TData extends RowData>({
  table,
  caption,
  status = "success",
  isFetching = false,
  emptyState = "No results.",
  errorState = "The data could not be loaded.",
  skeletonRows = 5,
  loadingLabel = "Loading rows",
  className,
}: DataTableProps<TData>) {
  const rows = table.getRowModel().rows;
  const columnCount = Math.max(1, table.getVisibleLeafColumns().length);
  const busy = status === "pending" || isFetching;

  let body: ReactNode;
  if (status === "pending") {
    body = <DataTableSkeletonRows columns={columnCount} rows={skeletonRows} />;
  } else if (status === "error") {
    body = (
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={columnCount} className="p-0 whitespace-normal">
          {errorState}
        </TableCell>
      </TableRow>
    );
  } else if (rows.length === 0) {
    body = (
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={columnCount} className="p-0 whitespace-normal">
          {emptyState}
        </TableCell>
      </TableRow>
    );
  } else {
    body = rows.map((row) => (
      <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}>
        {row.getVisibleCells().map((cell) => (
          <TableCell key={cell.id} className={cell.column.columnDef.meta?.className}>
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </TableCell>
        ))}
      </TableRow>
    ));
  }

  return (
    <div
      aria-busy={busy || undefined}
      className={cn(
        "rounded-md border transition-opacity",
        isFetching && status === "success" && "opacity-60",
        className,
      )}
    >
      <Table>
        <TableCaption className="sr-only">{caption}</TableCaption>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  colSpan={header.colSpan}
                  scope="col"
                  aria-sort={ariaSort(header.column)}
                  style={
                    header.column.columnDef.size === undefined
                      ? undefined
                      : { width: header.getSize() }
                  }
                  className={header.column.columnDef.meta?.className}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>{body}</TableBody>
      </Table>
      {busy ? (
        <span role="status" className="sr-only">
          {loadingLabel}
        </span>
      ) : null}
    </div>
  );
}
