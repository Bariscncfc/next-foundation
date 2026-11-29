import type { PeopleInfiniteFilters, PeopleListFilters } from "../schemas/people.schema";

// Query keys of this feature, from the most general to the most specific. A key lists every
// dependency of the data (filters, page, id) as serializable values, never a token or a secret.
// The segments make targeted invalidation possible:
//   invalidate(peopleKeys.all)          everything of this feature
//   invalidate(peopleKeys.lists())      page lists and infinite lists, not details
//   invalidate(peopleKeys.pageLists())  page-based lists only
//   invalidate(peopleKeys.detail(id))   one person
// Page lists and infinite lists use different segments, so they can never share a cache entry
// (their data shapes differ).
export const peopleKeys = {
  all: ["people"] as const,
  lists: () => [...peopleKeys.all, "list"] as const,
  pageLists: () => [...peopleKeys.lists(), "page"] as const,
  list: (filters: PeopleListFilters) => [...peopleKeys.pageLists(), filters] as const,
  infiniteLists: () => [...peopleKeys.lists(), "infinite"] as const,
  infinite: (filters: PeopleInfiniteFilters) => [...peopleKeys.infiniteLists(), filters] as const,
  details: () => [...peopleKeys.all, "detail"] as const,
  detail: (id: string) => [...peopleKeys.details(), id] as const,
};

export const peopleMutationKeys = {
  create: ["people", "create"] as const,
  update: ["people", "update"] as const,
  remove: ["people", "remove"] as const,
};
