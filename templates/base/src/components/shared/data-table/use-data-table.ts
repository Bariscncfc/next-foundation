"use client";
"use no memo";

import {
  type PaginationState,
  type RowData,
  type Table,
  type TableOptions,
  type TableState,
  useReactTable,
} from "@tanstack/react-table";
import { useMemo } from "react";

import { getServerPageCount } from "@/lib/data-table/state";
import { type DataTableModeOptions, getDataTableModeOptions } from "@/lib/data-table/table-options";
import type { ServerPaginationInfo } from "@/lib/data-table/types";

type ManagedOptions<TData extends RowData> =
  keyof DataTableModeOptions<TData> | "getRowId" | "rowCount" | "pageCount";

type BaseOptions<TData extends RowData> = Omit<TableOptions<TData>, ManagedOptions<TData>> & {
  /** Stable row identity (a backend id). Selection is keyed by it, never by row index. */
  readonly getRowId: (row: TData, index: number) => string;
};

export type UseDataTableOptions<TData extends RowData> = BaseOptions<TData> &
  (
    | { readonly mode: "client" }
    | {
        readonly mode: "server";
        /** Server mode renders exactly one backend page, so pagination must be controlled. */
        readonly state: Partial<TableState> & { readonly pagination: PaginationState };
        readonly serverPagination: ServerPaginationInfo;
      }
  );

/**
 * `useReactTable` with the template's mode rules applied (see `getDataTableModeOptions`). The table
 * stays headless and data-source agnostic: the feature supplies rows from its own query and owns
 * the controlled state (usually URL search params). TanStack Table caches row models on first use,
 * so `mode` must stay the same for a mounted table; remount with a new `key` to switch modes.
 */
export function useDataTable<TData extends RowData>(
  options: UseDataTableOptions<TData>,
): Table<TData> {
  const { mode } = options;
  const modeOptions = useMemo(() => getDataTableModeOptions<TData>(mode), [mode]);
  // The table instance is intentionally unmemoized (see "use no memo" above and ADR-0019).
  // eslint-disable-next-line react-hooks/incompatible-library -- acknowledged: TanStack Table opts out of React Compiler memoization
  return useReactTable({ ...withoutModeProps(options), ...modeOptions });
}

function withoutModeProps<TData extends RowData>(
  options: UseDataTableOptions<TData>,
): BaseOptions<TData> & Pick<TableOptions<TData>, "rowCount" | "pageCount"> {
  if (options.mode === "client") {
    const { mode: _mode, ...tableOptions } = options;
    return tableOptions;
  }
  const { mode: _mode, serverPagination, ...tableOptions } = options;
  const { pageIndex, pageSize } = options.state.pagination;
  return serverPagination.kind === "total"
    ? { ...tableOptions, rowCount: serverPagination.totalRows }
    : { ...tableOptions, pageCount: getServerPageCount(serverPagination, pageIndex, pageSize) };
}
