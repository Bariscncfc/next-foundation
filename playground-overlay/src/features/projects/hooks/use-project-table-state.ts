"use client";

import {
  functionalUpdate,
  type PaginationState,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";

import { useSearchParamUpdates } from "@/hooks/use-search-param-updates";
import { pageIndexFromParam, toTableSearchParamUpdates } from "@/lib/data-table/search-params";
import type { DateOnly } from "@/utils/dates";
import { toSearchParamsRecord } from "@/utils/search-params";

import type { ProjectPriority, ProjectStatus } from "../schemas/project.schema";
import {
  DEFAULT_PROJECT_PAGE_SIZE,
  DEFAULT_PROJECT_SORTING,
  hasActiveProjectFilters,
  parseProjectSearchParams,
  toProjectListQuery,
} from "../schemas/project-search-params";

const TABLE_DEFAULTS = { pageSize: DEFAULT_PROJECT_PAGE_SIZE, sorting: DEFAULT_PROJECT_SORTING };

/**
 * The project table's state lives in the URL (shareable, Back/Forward aware) and nowhere else: no
 * Zustand copy, no local mirror. It is parsed with the same allowlisting schema on every render.
 *
 * History policy: page, page size, sort, and filter changes push an entry (Back undoes them);
 * typing in the search box and page corrections after a delete replace the current entry. Every
 * filter change resets the page. Defaults are omitted from the URL, and unrelated parameters stay.
 */
export function useProjectTableState() {
  const searchParams = useSearchParams();
  const updateSearchParams = useSearchParamUpdates();
  const state = parseProjectSearchParams(toSearchParamsRecord(new URLSearchParams(searchParams)));
  const pagination: PaginationState = {
    pageIndex: pageIndexFromParam(state.page),
    pageSize: state.pageSize,
  };

  return {
    state,
    pagination,
    sorting: state.sort,
    query: toProjectListQuery(state),
    isFiltered: hasActiveProjectFilters(state),

    onPaginationChange: (updater: Updater<PaginationState>) => {
      const next = functionalUpdate(updater, pagination);
      updateSearchParams(toTableSearchParamUpdates(next, TABLE_DEFAULTS));
    },
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = functionalUpdate(updater, state.sort);
      updateSearchParams({
        ...toTableSearchParamUpdates({ sorting: next }, TABLE_DEFAULTS),
        page: null,
      });
    },
    /** Moves to a valid page without adding a history entry (after a delete emptied the last page). */
    replacePageIndex: (pageIndex: number) =>
      updateSearchParams(toTableSearchParamUpdates({ pageIndex }, TABLE_DEFAULTS), {
        history: "replace",
      }),

    setSearch: (q: string) => updateSearchParams({ q, page: null }, { history: "replace" }),
    setStatuses: (status: ProjectStatus[]) => updateSearchParams({ status, page: null }),
    setPriority: (priority: ProjectPriority | undefined) =>
      updateSearchParams({ priority, page: null }),
    setConfidential: (confidential: boolean | undefined) =>
      updateSearchParams({ confidential, page: null }),
    setStartRange: (range: { from?: DateOnly; to?: DateOnly }) =>
      updateSearchParams({ from: range.from, to: range.to, page: null }),
    resetFilters: () =>
      updateSearchParams({
        q: null,
        status: null,
        priority: null,
        confidential: null,
        from: null,
        to: null,
        page: null,
      }),
  };
}
