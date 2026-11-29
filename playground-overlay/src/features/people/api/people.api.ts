import type { HttpClient } from "@/lib/api/types";

import {
  type CreatePersonInput,
  PEOPLE_PAGE_SIZE,
  type PeopleInfiniteFilters,
  type PeopleListFilters,
  personCursorPageSchema,
  personPageSchema,
  personSchema,
  type UpdatePersonInput,
} from "../schemas/people.schema";

export interface PeopleRequestOptions {
  readonly signal?: AbortSignal;
}

function listQuery(filters: PeopleInfiniteFilters) {
  return {
    search: filters.search || undefined,
    role: filters.role === "all" ? undefined : filters.role,
    sortBy: "name",
    sortDirection: filters.sortDirection,
  };
}

/**
 * The endpoints of this feature on top of any HTTP client. The browser and the server use the same
 * functions (and therefore the same schemas and response types) with `clientApi` or `serverApi`
 * injected, so prefetched server data and browser refetches cannot drift apart.
 */
export function createPeopleApi(client: HttpClient) {
  return {
    list: (filters: PeopleListFilters, { signal }: PeopleRequestOptions = {}) =>
      client.get("/people", {
        query: { ...listQuery(filters), page: filters.page, pageSize: PEOPLE_PAGE_SIZE },
        schema: personPageSchema,
        signal,
      }),
    listByCursor: (
      filters: PeopleInfiniteFilters & { cursor?: string },
      { signal }: PeopleRequestOptions = {},
    ) =>
      client.get("/people/cursor", {
        query: { ...listQuery(filters), cursor: filters.cursor, limit: PEOPLE_PAGE_SIZE },
        schema: personCursorPageSchema,
        signal,
      }),
    get: (id: string, { signal }: PeopleRequestOptions = {}) =>
      client.get(`/people/${encodeURIComponent(id)}`, { schema: personSchema, signal }),
    create: (input: CreatePersonInput) =>
      client.post("/people", { json: input, schema: personSchema }),
    update: (id: string, input: UpdatePersonInput) =>
      client.patch(`/people/${encodeURIComponent(id)}`, { json: input, schema: personSchema }),
    remove: (id: string) => client.delete(`/people/${encodeURIComponent(id)}`, { parse: "none" }),
  };
}

export type PeopleApi = ReturnType<typeof createPeopleApi>;
