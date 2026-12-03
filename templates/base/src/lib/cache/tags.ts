// Cache tag naming. Tags select which cached entries a revalidation call refreshes; they never
// change which entry a request reads (Next.js keys fetch entries by URL, method, headers, and body).
//
// A tag is lowercase segments joined by ":" (`products`, `products:id:42`,
// `products:tenant:acme:locale:tr`). Segments cannot contain the separator, so two different
// scopes can never produce the same tag.

const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/;
const SEPARATOR = ":";
/** Next.js limits, also enforced by the HTTP client for `next.tags`. */
export const MAX_TAG_LENGTH = 256;
export const MAX_TAGS_PER_REQUEST = 128;

/** Throws a `TypeError` unless `tag` follows the naming rules above. */
export function assertCacheTag(tag: string): void {
  if (
    typeof tag !== "string" ||
    tag.length === 0 ||
    tag.length > MAX_TAG_LENGTH ||
    !tag.split(SEPARATOR).every((segment) => SEGMENT.test(segment))
  ) {
    throw new TypeError(
      `Invalid cache tag "${String(tag)}": use lowercase segments of a-z, 0-9, ".", "_", "-" joined by ":" (at most ${MAX_TAG_LENGTH} characters).`,
    );
  }
}

/** Joins validated segments into a tag: `cacheTag("products", "id", 42)` is `products:id:42`. */
export function cacheTag(...segments: readonly (string | number)[]): string {
  // Checked one by one: a segment containing ":" (a tenant id of "acme:locale:tr") would otherwise
  // produce another scope's tag.
  for (const segment of segments) {
    if (!SEGMENT.test(String(segment))) {
      throw new TypeError(
        `Invalid cache tag segment "${String(segment)}": use a-z, 0-9, ".", "_", "-" without ":".`,
      );
    }
  }
  const tag = segments.map(String).join(SEPARATOR);
  assertCacheTag(tag);
  return tag;
}

/** Validates, de-duplicates, and freezes a tag list. */
export function normalizeCacheTags(tags: readonly string[]): readonly string[] {
  const unique = [...new Set(tags)];
  unique.forEach(assertCacheTag);
  if (unique.length > MAX_TAGS_PER_REQUEST) {
    throw new TypeError(`A request may carry at most ${MAX_TAGS_PER_REQUEST} cache tags.`);
  }
  return Object.freeze(unique);
}

/** Who a cached response is shared with. Tenant and locale narrow invalidation to that audience. */
export interface CacheScope {
  readonly tenant?: string;
  readonly locale?: string;
}

function scopeSegments({ tenant, locale }: CacheScope): string[] {
  return [
    ...(tenant === undefined ? [] : ["tenant", tenant]),
    ...(locale === undefined ? [] : ["locale", locale]),
  ];
}

/**
 * Tag factory for one resource, owned by the feature that fetches it (next to its query keys):
 *
 * ```ts
 * export const productTags = defineCacheTags("products");
 * productTags.all();                                  // "products"
 * productTags.detail(42);                             // "products:id:42"
 * productTags.scoped({ tenant: "acme", locale: "tr" }); // "products:tenant:acme:locale:tr"
 * ```
 *
 * Tag a response with every tag that should refresh it (usually `all()` plus the narrowest one),
 * then revalidate the narrowest tag that covers a change.
 */
export function defineCacheTags(resource: string) {
  cacheTag(resource);
  return Object.freeze({
    all: (): string => resource,
    detail: (id: string | number, scope: CacheScope = {}): string =>
      cacheTag(resource, ...scopeSegments(scope), "id", id),
    scoped: (scope: CacheScope): string => cacheTag(resource, ...scopeSegments(scope)),
  });
}
