// Zod building blocks for list state kept in the URL (page, page size, sort, search, filters).
//
// Search parameters are untrusted. Every builder falls back to a default (through `.catch()` or a
// transform that accepts any input), so a hand-edited or stale link renders a valid view instead of
// throwing. The transforms start from `z.unknown().optional()`: inside `z.object`, Zod 4 rejects a
// missing key for a plain `z.unknown().transform()`.
//
// Feed them the record from `toSearchParamsRecord()` (Client Components) or the awaited
// `searchParams` (Server Components):
//
//   const projectsUrlSchema = z.object({
//     page: pageParam(),
//     pageSize: pageSizeParam([10, 20, 50], 10),
//     sort: sortParam(["name", "startDate"]),
//     search: searchTextParam(),
//     status: multiEnumParam(["active", "paused"]),
//   });
//
// Writing goes through `applySearchParamUpdates` (P7), which preserves unrelated parameters.
// `toTableSearchParamUpdates` omits defaults so the canonical URL stays short and stable.
import type { SortingState } from "@tanstack/react-table";
import { z } from "zod";

import { isDateOnly } from "@/utils/dates";
import type { SearchParamUpdates } from "@/utils/search-params";

import { fromBackendPage, parseSortParam, serializeSortParam, toBackendPage } from "./state";

const MAX_PAGE = 100_000;

/** One-based page number; invalid -> 1. */
export function pageParam() {
  return z.coerce.number().int().min(1).max(MAX_PAGE).catch(1);
}

/** Page size restricted to the offered options; invalid -> `fallback`. */
export function pageSizeParam(options: readonly number[], fallback: number) {
  return z.coerce
    .number()
    .int()
    .refine((size) => options.includes(size))
    .catch(fallback);
}

/** `column.asc|desc` for an allowed column id; invalid -> `fallback` (unsorted by default). */
export function sortParam(allowedColumnIds: readonly string[], fallback: SortingState = []) {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      const sorting = parseSortParam(value, allowedColumnIds);
      return sorting.length > 0 ? sorting : fallback;
    });
}

/** Free text, trimmed and truncated; anything else -> "". */
export function searchTextParam(maxLength = 100) {
  return z
    .string()
    .transform((value) => value.trim().slice(0, maxLength))
    .catch("");
}

/** One value of an allowlist; invalid -> `fallback`. */
export function enumParam<const TValue extends string, TFallback extends TValue | undefined>(
  values: readonly TValue[],
  fallback: TFallback,
) {
  return z
    .unknown()
    .optional()
    .transform(
      (value): TValue | TFallback => values.find((allowed) => allowed === value) ?? fallback,
    );
}

/**
 * Repeated parameter (`?status=a&status=b`) restricted to an allowlist. Unknown values are dropped,
 * duplicates removed, and the result ordered like `values`, so equal selections serialize equally.
 */
export function multiEnumParam<const TValue extends string>(values: readonly TValue[]) {
  return z
    .unknown()
    .optional()
    .transform((value): TValue[] => {
      const received: unknown[] = Array.isArray(value) ? value : value === undefined ? [] : [value];
      return values.filter((allowed) => received.includes(allowed));
    });
}

/** `"true"` / `"false"`; anything else -> `undefined` (no filter). */
export function booleanParam() {
  return z
    .unknown()
    .optional()
    .transform((value) => (value === "true" ? true : value === "false" ? false : undefined));
}

/** A `YYYY-MM-DD` calendar day; anything else -> `undefined`. */
export function dateOnlyParam() {
  return z
    .unknown()
    .optional()
    .transform((value) => (isDateOnly(value) ? value : undefined));
}

export interface TableUrlState {
  readonly pageIndex: number;
  readonly pageSize: number;
  readonly sorting: SortingState;
}

export interface TableUrlDefaults {
  readonly pageSize: number;
  readonly sorting?: SortingState;
}

/** The parsed one-based `page` as a zero-based `pageIndex`. */
export function pageIndexFromParam(page: number): number {
  return fromBackendPage(page);
}

/**
 * URL updates for page, page size, and sort. Defaults become `null` (the parameter is removed).
 * Combine with filter updates and pass the result to `useSearchParamUpdates()`.
 */
export function toTableSearchParamUpdates(
  state: Partial<TableUrlState>,
  defaults: TableUrlDefaults,
): SearchParamUpdates {
  const updates: Record<string, string | number | null> = {};
  if (state.pageIndex !== undefined) {
    updates.page = state.pageIndex <= 0 ? null : toBackendPage(state.pageIndex);
  }
  if (state.pageSize !== undefined) {
    updates.pageSize = state.pageSize === defaults.pageSize ? null : state.pageSize;
  }
  if (state.sorting !== undefined) {
    const value = serializeSortParam(state.sorting);
    updates.sort = value === serializeSortParam(defaults.sorting ?? []) ? null : value;
  }
  return updates;
}
