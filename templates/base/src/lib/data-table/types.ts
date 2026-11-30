// Contracts shared by the data table components and the features that feed them. The table never
// fetches: a feature turns its own query result into rows and one of these pagination shapes.
import type { RowData } from "@tanstack/react-table";

declare module "@tanstack/react-table" {
  // Interface merging requires the library's exact type parameters, even when unused.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Human-readable column name for menus (column visibility) when the header is not text. */
    label?: string;
    /** Extra classes for the column's header and body cells. */
    className?: string;
  }
}

/**
 * `client`: the table receives every row and filters, sorts, and paginates them itself.
 * `server`: the table receives one page; the backend filtered, sorted, and paginated it.
 */
export type DataTableMode = "client" | "server";

/** How much the backend told us about the result size of a server-paginated list. */
export type ServerPaginationInfo =
  /** The total number of matching rows is known. */
  | { readonly kind: "total"; readonly totalRows: number }
  /** The backend does not count: only whether another page exists. Never invent a total. */
  | { readonly kind: "unknown-total"; readonly hasNextPage: boolean };

/** Typed option for select-style filters. */
export interface DataTableFilterOption<TValue extends string = string> {
  readonly value: TValue;
  readonly label: string;
  /** Number of rows with this value, when the backend or the client row model provides it. */
  readonly count?: number;
}
