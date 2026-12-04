// Pure helpers for URL state. The URL is the owner of shareable state (search text, page, sort,
// filters, selected tab); these helpers change some parameters and leave every other one alone.
// Values from a URL are untrusted: parse them with a Zod schema that falls back to defaults
// (`z.enum([...]).catch("all")`) instead of casting.

export type SearchParamPrimitive = string | number | boolean;

/**
 * Parameters to change. `null`, `undefined`, an empty string, and an empty array remove the
 * parameter; an array becomes repeated keys; anything else replaces the current value.
 */
export type SearchParamUpdates = Readonly<
  Record<string, SearchParamPrimitive | readonly SearchParamPrimitive[] | null | undefined>
>;

/** Returns a copy of `current` with `updates` applied. Parameters not named in `updates` stay. */
export function applySearchParamUpdates(
  current: URLSearchParams | string,
  updates: SearchParamUpdates,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const [key, value] of Object.entries(updates)) {
    next.delete(key);
    if (value === null || value === undefined) continue;
    for (const item of typeof value === "object" ? value : [value]) {
      const text = String(item);
      if (text !== "") next.append(key, text);
    }
  }
  return next;
}

/**
 * The shape of Next.js `searchParams` for a Server Component: a key maps to one string, or to an
 * array when it is repeated. Feed it to a schema, which decides what is acceptable.
 */
export function toSearchParamsRecord(params: URLSearchParams): Record<string, string | string[]> {
  const record: Record<string, string | string[]> = {};
  for (const key of new Set(params.keys())) {
    const values = params.getAll(key);
    record[key] = values.length === 1 ? (values[0] ?? "") : values;
  }
  return record;
}

/** `pathname` plus the query string, without a trailing `?` when there are no parameters. */
export function buildHref(pathname: string, params: URLSearchParams): string {
  const query = params.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}
