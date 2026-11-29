"use client";

import { useSearchParams } from "next/navigation";

import { useSearchParamUpdates } from "@/hooks/use-search-param-updates";
import { toSearchParamsRecord } from "@/utils/search-params";

import { parsePeopleSearchParams, type PeopleListFilters } from "../schemas/people.schema";

const DEFAULT_FILTERS: PeopleListFilters = {
  search: "",
  role: "all",
  sortDirection: "asc",
  page: 1,
};

/**
 * The list filters and the selected person, read from the URL (the owner of this state) and
 * validated with the same schema the server uses. Changing a filter resets the page; the page
 * number and the selection push a history entry, typing replaces the current one.
 */
export function usePeopleSearchParams() {
  const searchParams = useSearchParams();
  const updateSearchParams = useSearchParamUpdates();
  const { filters, personId } = parsePeopleSearchParams(
    toSearchParamsRecord(new URLSearchParams(searchParams)),
  );

  return {
    filters,
    personId,
    setSearch: (search: string) =>
      updateSearchParams({ search, page: null }, { history: "replace" }),
    setRole: (role: PeopleListFilters["role"]) =>
      updateSearchParams({ role: role === DEFAULT_FILTERS.role ? null : role, page: null }),
    setSortDirection: (sortDirection: PeopleListFilters["sortDirection"]) =>
      updateSearchParams({
        sortDirection: sortDirection === DEFAULT_FILTERS.sortDirection ? null : sortDirection,
        page: null,
      }),
    setPage: (page: number) => updateSearchParams({ page: page <= 1 ? null : page }),
    selectPerson: (id: string | undefined) => updateSearchParams({ person: id }),
    clearFilters: () =>
      updateSearchParams({ search: null, role: null, sortDirection: null, page: null }),
  };
}
