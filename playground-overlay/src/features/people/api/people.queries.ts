import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import type { PeopleInfiniteFilters, PeopleListFilters } from "../schemas/people.schema";
import type { PeopleApi } from "./people.api";
import { peopleKeys } from "./people.keys";

/**
 * Query definitions (key + function) for this feature. They are created from an API object, so the
 * browser binds `clientApi` and a Server Component binds `serverApi`, while both use the same
 * keys. This module imports no server-only code and no component, and the TanStack `signal` is
 * forwarded to the request so a superseded or unmounted query cancels its HTTP call.
 *
 * The same options serve `useQuery`, `prefetchQuery`, `fetchQuery`, `getQueryData`, and
 * `invalidateQueries`.
 */
export function createPeopleQueries(api: PeopleApi) {
  return {
    list: (filters: PeopleListFilters) =>
      queryOptions({
        queryKey: peopleKeys.list(filters),
        queryFn: ({ signal }) => api.list(filters, { signal }),
      }),

    detail: (id: string) =>
      queryOptions({
        queryKey: peopleKeys.detail(id),
        queryFn: ({ signal }) => api.get(id, { signal }),
      }),

    // The page param is the cursor; the empty string stands for the first page.
    infinite: (filters: PeopleInfiniteFilters) =>
      infiniteQueryOptions({
        queryKey: peopleKeys.infinite(filters),
        queryFn: ({ pageParam, signal }) =>
          api.listByCursor(
            { ...filters, cursor: pageParam === "" ? undefined : pageParam },
            { signal },
          ),
        initialPageParam: "",
        getNextPageParam: (lastPage) => lastPage.nextCursor,
      }),
  };
}

export type PeopleQueries = ReturnType<typeof createPeopleQueries>;
