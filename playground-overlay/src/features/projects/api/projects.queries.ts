import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";

import type { ProjectListQuery } from "../schemas/project-search-params";
import type { ProjectsApi } from "./projects.api";
import { projectKeys, type ProjectsScope } from "./projects.keys";

export function createProjectQueries(api: ProjectsApi) {
  return {
    // `keepPreviousData` keeps the current page on screen while the next one loads, so the table
    // shows a busy state instead of collapsing to skeleton rows on every page change.
    pageList: (
      scope: ProjectsScope,
      query: ProjectListQuery,
      options: { simulateFailure?: boolean } = {},
    ) =>
      queryOptions({
        queryKey: projectKeys.pageList(scope, query, options.simulateFailure),
        queryFn: ({ signal }) =>
          api.list(query, { signal, simulateFailure: options.simulateFailure }),
        placeholderData: keepPreviousData,
      }),

    detail: (scope: ProjectsScope, id: string) =>
      queryOptions({
        queryKey: projectKeys.detail(scope, id),
        queryFn: ({ signal }) => api.get(id, { signal }),
      }),

    owners: (scope: ProjectsScope, search: string, limit = 8) =>
      queryOptions({
        queryKey: projectKeys.owners(scope, search, limit),
        queryFn: ({ signal }) => api.owners(search, limit, { signal }),
        placeholderData: keepPreviousData,
        staleTime: 60_000,
      }),

    // The page param is the cursor; "" stands for the first page.
    cursorList: (scope: ProjectsScope) =>
      infiniteQueryOptions({
        queryKey: projectKeys.cursorList(scope),
        queryFn: ({ pageParam, signal }) =>
          api.listByCursor(pageParam === "" ? undefined : pageParam, { signal }),
        initialPageParam: "",
        getNextPageParam: (lastPage) => lastPage.nextCursor,
      }),
  };
}

export type ProjectQueries = ReturnType<typeof createProjectQueries>;
