"use client";

import type { ColumnDef, RowData } from "@tanstack/react-table";

import { Checkbox } from "@/components/ui/checkbox";

export interface SelectionColumnOptions<TData extends RowData> {
  /** Accessible name for a row checkbox, for example `row => \`Select ${row.name}\``. */
  readonly rowLabel: (row: TData) => string;
  readonly pageLabel?: string;
}

/**
 * A checkbox column for row selection. "Select all" selects the rows on the current page only, so
 * a bulk action never reaches rows the user has not seen. Rows are selected by `getRowId`.
 */
export function createSelectionColumn<TData extends RowData>({
  rowLabel,
  pageLabel = "Select all rows on this page",
}: SelectionColumnOptions<TData>): ColumnDef<TData> {
  return {
    id: "select",
    enableSorting: false,
    enableHiding: false,
    size: 40,
    header: ({ table }) => (
      <Checkbox
        aria-label={pageLabel}
        checked={
          table.getIsAllPageRowsSelected()
            ? true
            : table.getIsSomePageRowsSelected()
              ? "indeterminate"
              : false
        }
        disabled={table.getRowModel().rows.length === 0}
        onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        aria-label={rowLabel(row.original)}
        checked={row.getIsSelected()}
        disabled={!row.getCanSelect()}
        onCheckedChange={(checked) => row.toggleSelected(checked === true)}
      />
    ),
  };
}
