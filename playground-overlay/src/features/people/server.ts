import "server-only";

import type { QueryClient } from "@tanstack/react-query";

import { createPeopleQueries } from "./api/people.queries";
import { peopleServerApi } from "./api/people.server";
import type { PeopleListFilters } from "./schemas/people.schema";

const serverQueries = createPeopleQueries(peopleServerApi);

/**
 * Prefetches the page list through `serverApi`, under the same key the browser uses. A failed
 * prefetch does not throw and is not dehydrated: the browser then fetches the list itself and
 * shows its own loading and error states.
 */
export function prefetchPeopleList(queryClient: QueryClient, filters: PeopleListFilters) {
  return queryClient.prefetchQuery(serverQueries.list(filters));
}
