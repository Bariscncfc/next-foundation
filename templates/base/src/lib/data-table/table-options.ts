// The TanStack Table options that define the two table modes. Keeping them in one place guarantees
// that a server-paginated page is never sorted, filtered, or paginated a second time in the browser.
import {
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type RowData,
  type TableOptions,
} from "@tanstack/react-table";

import type { DataTableMode } from "./types";

export type DataTableModeOptions<TData extends RowData> = Pick<
  TableOptions<TData>,
  | "getCoreRowModel"
  | "getFilteredRowModel"
  | "getSortedRowModel"
  | "getPaginationRowModel"
  | "getFacetedRowModel"
  | "getFacetedUniqueValues"
  | "manualPagination"
  | "manualSorting"
  | "manualFiltering"
  | "autoResetPageIndex"
>;

/**
 * `client`: client row models for filtering, sorting, pagination, and facets; the page index resets
 * when the data or the filters change.
 *
 * `server`: `manualPagination`, `manualSorting`, and `manualFiltering`, and no client row models. The
 * rows are rendered exactly as received, and the page index changes only through controlled state.
 */
export function getDataTableModeOptions<TData extends RowData>(
  mode: DataTableMode,
): DataTableModeOptions<TData> {
  if (mode === "server") {
    return {
      getCoreRowModel: getCoreRowModel(),
      manualPagination: true,
      manualSorting: true,
      manualFiltering: true,
      autoResetPageIndex: false,
    };
  }
  return {
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination: false,
    manualSorting: false,
    manualFiltering: false,
    autoResetPageIndex: true,
  };
}
