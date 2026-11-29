// Backend-independent contracts for list endpoints. They describe the shapes services map their
// backend's responses to; they are not a universal API envelope. A service whose backend uses
// other names (`results`, `next`, `total_count`, ...) maps them in an adapter next to the request.

export type SortDirection = "asc" | "desc";

/** Query parameters for page-based endpoints. Pages are 1-based. */
export interface PageParams {
  page?: number;
  pageSize?: number;
}

/** Query parameters for cursor-based endpoints. The cursor is opaque to the client. */
export interface CursorParams {
  cursor?: string;
  limit?: number;
}

export interface SortParams<TField extends string = string> {
  sortBy?: TField;
  sortDirection?: SortDirection;
}

/** A page of results. `totalItems` and `totalPages` are optional: not every backend counts. */
export interface PageResponse<TItem> {
  items: readonly TItem[];
  page: number;
  pageSize: number;
  totalItems?: number;
  totalPages?: number;
}

/** A slice of results. `nextCursor` is `null` after the last slice. */
export interface CursorResponse<TItem> {
  items: readonly TItem[];
  nextCursor: string | null;
  previousCursor?: string | null;
}
