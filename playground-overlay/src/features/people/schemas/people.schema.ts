import { z } from "zod";

export const PEOPLE_PAGE_SIZE = 5;

export const personRoleSchema = z.enum(["admin", "member", "viewer"]);

export const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: personRoleSchema,
});
export type Person = z.output<typeof personSchema>;

/** Page-based response; compatible with `PageResponse<Person>` from `@/types/pagination`. */
export const personPageSchema = z.object({
  items: z.array(personSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalItems: z.number().int().optional(),
  totalPages: z.number().int().optional(),
});
export type PersonPage = z.output<typeof personPageSchema>;

/** Cursor-based response; compatible with `CursorResponse<Person>`. */
export const personCursorPageSchema = z.object({
  items: z.array(personSchema),
  nextCursor: z.string().nullable(),
});
export type PersonCursorPage = z.output<typeof personCursorPageSchema>;

export const createPersonInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  role: personRoleSchema.default("member"),
});
export type CreatePersonInput = z.input<typeof createPersonInputSchema>;

export const updatePersonInputSchema = z.object({ name: z.string().trim().min(1).max(60) });
export type UpdatePersonInput = z.output<typeof updatePersonInputSchema>;

// URL state. Search parameters are untrusted: every field falls back to its default instead of
// throwing, so a hand-edited or stale link renders the default view.
export const peopleFiltersSchema = z.object({
  search: z.string().trim().max(60).catch(""),
  role: z.enum(["all", ...personRoleSchema.options]).catch("all"),
  sortDirection: z.enum(["asc", "desc"]).catch("asc"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type PeopleListFilters = z.output<typeof peopleFiltersSchema>;

/** Filters of a cursor-based list: the position is a cursor, not a page number. */
export type PeopleInfiniteFilters = Omit<PeopleListFilters, "page">;

const peopleSearchParamsSchema = peopleFiltersSchema.extend({
  person: z
    .string()
    .regex(/^p\d{1,6}$/)
    .optional()
    .catch(undefined),
});

/** Splits untrusted search parameters into list filters and the selected person id. */
export function parsePeopleSearchParams(input: unknown): {
  filters: PeopleListFilters;
  personId: string | undefined;
} {
  const { person, ...filters } = peopleSearchParamsSchema.parse(input ?? {});
  return { filters, personId: person };
}
