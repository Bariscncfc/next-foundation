import type { SortingState } from "@tanstack/react-table";
import { z } from "zod";

import {
  booleanParam,
  dateOnlyParam,
  enumParam,
  multiEnumParam,
  pageParam,
  pageSizeParam,
  searchTextParam,
  sortParam,
} from "@/lib/data-table/search-params";
import { toBackendSort } from "@/lib/data-table/state";
import type { SortDirection } from "@/types/pagination";

import {
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
  type ProjectPriority,
  type ProjectStatus,
} from "./project.schema";

export const PROJECT_PAGE_SIZES = [10, 20, 50] as const;
export const DEFAULT_PROJECT_PAGE_SIZE = 10;

/**
 * Table column id -> backend sort field. This allowlist is the only way a column id reaches the
 * backend; a hand-edited `?sort=` for any other column falls back to the default sort.
 */
export const PROJECT_SORT_FIELDS = {
  name: "name",
  startDate: "startDate",
  budget: "budget",
  updatedAt: "updatedAt",
} as const;
export type ProjectSortField = (typeof PROJECT_SORT_FIELDS)[keyof typeof PROJECT_SORT_FIELDS];
export const PROJECT_SORTABLE_COLUMNS: readonly string[] = Object.keys(PROJECT_SORT_FIELDS);
export const DEFAULT_PROJECT_SORTING: SortingState = [{ id: "updatedAt", desc: true }];

const projectTableUrlSchema = z.object({
  page: pageParam(),
  pageSize: pageSizeParam(PROJECT_PAGE_SIZES, DEFAULT_PROJECT_PAGE_SIZE),
  sort: sortParam(PROJECT_SORTABLE_COLUMNS, DEFAULT_PROJECT_SORTING),
  q: searchTextParam(100),
  status: multiEnumParam(PROJECT_STATUSES),
  priority: enumParam(PROJECT_PRIORITIES, undefined),
  confidential: booleanParam(),
  from: dateOnlyParam(),
  to: dateOnlyParam(),
});
export type ProjectTableUrlState = z.output<typeof projectTableUrlSchema>;

/** Parses untrusted search parameters; every invalid value falls back to its default. */
export function parseProjectSearchParams(input: unknown): ProjectTableUrlState {
  return projectTableUrlSchema.parse(input ?? {});
}

/** The backend request for a table state. Part of the query key, so it holds only plain values. */
export interface ProjectListQuery {
  readonly page: number;
  readonly pageSize: number;
  readonly search: string;
  readonly status: readonly ProjectStatus[];
  readonly priority: ProjectPriority | undefined;
  readonly confidential: boolean | undefined;
  readonly startFrom: string | undefined;
  readonly startTo: string | undefined;
  readonly sortBy: ProjectSortField;
  readonly sortDirection: SortDirection;
}

export function toProjectListQuery(state: ProjectTableUrlState): ProjectListQuery {
  const sort = toBackendSort(state.sort, PROJECT_SORT_FIELDS) ?? {
    sortBy: "updatedAt",
    sortDirection: "desc",
  };
  return {
    page: state.page,
    pageSize: state.pageSize,
    search: state.q,
    status: state.status,
    priority: state.priority,
    confidential: state.confidential,
    startFrom: state.from,
    startTo: state.to,
    sortBy: sort.sortBy,
    sortDirection: sort.sortDirection,
  };
}

export function hasActiveProjectFilters(state: ProjectTableUrlState): boolean {
  return (
    state.q !== "" ||
    state.status.length > 0 ||
    state.priority !== undefined ||
    state.confidential !== undefined ||
    state.from !== undefined ||
    state.to !== undefined
  );
}
