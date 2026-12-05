// Pure helpers between TanStack Table state, URLs, and backend queries.
//
// Page numbering: TanStack Table and the UI use a zero-based `pageIndex`; the URL and the P6
// `PageParams` contract use a one-based `page`. Convert only at those edges, with `toBackendPage`
// and `fromBackendPage`.
import type { RowSelectionState, SortingState, VisibilityState } from "@tanstack/react-table";

import type { ServerPaginationInfo } from "./types";

/** Local sort direction — mirrors api `SortDirection` without requiring the api module. */
export type SortDirection = "asc" | "desc";

/** Zero-based table page index -> one-based backend/URL page. */
export function toBackendPage(pageIndex: number): number {
  return Number.isSafeInteger(pageIndex) && pageIndex > 0 ? pageIndex + 1 : 1;
}

/** One-based backend/URL page -> zero-based table page index. */
export function fromBackendPage(page: number): number {
  return Number.isSafeInteger(page) && page > 1 ? page - 1 : 0;
}

/** Number of pages for a known total (0 rows -> 0 pages). */
export function getPageCount(totalRows: number, pageSize: number): number {
  if (!(totalRows > 0) || !(pageSize > 0)) return 0;
  return Math.ceil(totalRows / pageSize);
}

/**
 * The page count to hand to TanStack Table in server mode. With a known total it is exact. With an
 * unknown total it is "at least": the current page plus one more when the backend reports another
 * page, so Next works without claiming a total (no "of N", no Last button).
 */
export function getServerPageCount(
  info: ServerPaginationInfo,
  pageIndex: number,
  pageSize: number,
): number {
  if (info.kind === "total") return getPageCount(info.totalRows, pageSize);
  return pageIndex + (info.hasNextPage ? 2 : 1);
}

/**
 * The page index to show for a known total. A page past the end (after deleting the last rows of
 * the last page, or from a stale link) moves to the last existing page; an empty result is page 0.
 */
export function clampPageIndex(pageIndex: number, totalRows: number, pageSize: number): number {
  const lastIndex = Math.max(0, getPageCount(totalRows, pageSize) - 1);
  return Math.min(Math.max(0, pageIndex), lastIndex);
}

/** One-based range of rows on the current page (`{ from: 11, to: 20 }`), or `undefined` if none. */
export function getPageRowRange(
  pageIndex: number,
  pageSize: number,
  rowsOnPage: number,
): { from: number; to: number } | undefined {
  if (rowsOnPage <= 0) return undefined;
  const from = pageIndex * pageSize + 1;
  return { from, to: from + rowsOnPage - 1 };
}

export interface BackendSort<TField extends string> {
  readonly sortBy: TField;
  readonly sortDirection: SortDirection;
}

/**
 * Maps the table's sorting to the backend's sort fields through a feature-owned allowlist
 * (`{ name: "name", startDate: "start_date" }`). Columns that are not listed are ignored, so a
 * hand-edited URL can never send an arbitrary field name to the backend. Only the first sort is used.
 */
export function toBackendSort<TColumnId extends string, TField extends string>(
  sorting: SortingState,
  allowlist: Readonly<Record<TColumnId, TField>>,
): BackendSort<TField> | undefined {
  for (const sort of sorting) {
    if (!Object.hasOwn(allowlist, sort.id)) continue;
    const field = Object.entries<TField>(allowlist).find(([columnId]) => columnId === sort.id)?.[1];
    if (field !== undefined) return { sortBy: field, sortDirection: sort.desc ? "desc" : "asc" };
  }
  return undefined;
}

/** `[{ id: "name", desc: true }]` -> `"name.desc"`; no sorting -> `null` (parameter removed). */
export function serializeSortParam(sorting: SortingState): string | null {
  const first = sorting[0];
  return first === undefined ? null : `${first.id}.${first.desc ? "desc" : "asc"}`;
}

/** Parses `"name.desc"` for an allowed column; anything else returns `[]` (unsorted). */
export function parseSortParam(value: unknown, allowedColumnIds: readonly string[]): SortingState {
  if (typeof value !== "string") return [];
  const match = /^([A-Za-z0-9_-]{1,64})\.(asc|desc)$/.exec(value);
  const id = match?.[1];
  if (id === undefined || !allowedColumnIds.includes(id)) return [];
  return [{ id, desc: match?.[2] === "desc" }];
}

/** Ids of the selected rows. Row ids are backend identifiers (`getRowId`), never row indexes. */
export function getSelectedRowIds(selection: RowSelectionState): string[] {
  return Object.entries(selection)
    .filter(([, selected]) => selected)
    .map(([id]) => id)
    .sort();
}

/**
 * Keeps only the selected rows that are still visible. The template's policy: a selection belongs
 * to the rows on screen, so bulk actions can never act on records the user cannot see.
 */
export function retainVisibleSelection(
  selection: RowSelectionState,
  visibleRowIds: readonly string[],
): RowSelectionState {
  const visible = new Set(visibleRowIds);
  const next: RowSelectionState = {};
  for (const [id, selected] of Object.entries(selection)) {
    if (selected && visible.has(id)) next[id] = true;
  }
  return next;
}

/**
 * Validates a stored or URL-provided column visibility map: only known, hideable column ids with
 * boolean values survive. Use it before restoring persisted table preferences.
 */
export function sanitizeColumnVisibility(
  value: unknown,
  hideableColumnIds: readonly string[],
): VisibilityState {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  const next: VisibilityState = {};
  for (const id of hideableColumnIds) {
    if (!Object.hasOwn(value, id)) continue;
    const visible: unknown = Object.entries(value).find(([key]) => key === id)?.[1];
    if (typeof visible === "boolean") next[id] = visible;
  }
  return next;
}
