// Absolute URL construction for canonical links, hreflang alternates, sitemaps, and structured data.
//
// Policy: URLs are built from the trusted site origin (never the request's Host header), paths have
// no trailing slash (Next.js `trailingSlash: false`, the root stays `/`), and query parameters are
// dropped unless a page explicitly declares them meaningful. Tracking parameters are never kept.
import { normalizePathname } from "@/utils/navigation";

const TRACKING_PARAMETER =
  /^(?:utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|mc_cid|mc_eid|_ga|_gl|ref)$/i;

export function isTrackingParameter(name: string): boolean {
  return TRACKING_PARAMETER.test(name);
}

/** True for root-relative paths (`/products`); rejects protocol-relative (`//host`) and absolute URLs. */
export function isInternalPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}

/** Joins a trusted origin and an internal path: `("https://example.com", "/en/")` gives `https://example.com/en`. */
export function absoluteUrl(origin: string, path: string): string {
  if (!isInternalPath(path)) throw new Error(`Expected a root-relative path, received "${path}".`);
  const base = new URL(origin);
  const pathname = normalizePathname(path);
  return pathname === "/" ? base.origin : `${base.origin}${pathname}`;
}

export interface CanonicalUrlOptions {
  /** The request's search parameters. Ignored unless `meaningfulParams` lists some of them. */
  readonly searchParams?:
    URLSearchParams | Readonly<Record<string, string | readonly string[] | undefined>>;
  /** Parameters that select different content (for example `page` on a paginated list). */
  readonly meaningfulParams?: readonly string[];
}

function toEntries(
  searchParams: NonNullable<CanonicalUrlOptions["searchParams"]>,
): Array<[string, string]> {
  if (searchParams instanceof URLSearchParams) return [...searchParams.entries()];
  return Object.entries(searchParams).flatMap(([name, value]): Array<[string, string]> => {
    if (value === undefined) return [];
    return (typeof value === "string" ? [value] : value).map((item) => [name, item]);
  });
}

/**
 * Self-referencing canonical URL. Only `meaningfulParams` survive (sorted by name for one stable
 * URL per page), tracking parameters never do, and the fragment is always dropped.
 */
export function canonicalUrl(
  origin: string,
  path: string,
  options: CanonicalUrlOptions = {},
): string {
  const url = absoluteUrl(origin, path);
  const allowed = new Set(options.meaningfulParams ?? []);
  if (allowed.size === 0 || options.searchParams === undefined) return url;
  const kept = toEntries(options.searchParams)
    .filter(([name, value]) => allowed.has(name) && !isTrackingParameter(name) && value !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (kept.length === 0) return url;
  return `${url}?${new URLSearchParams(kept).toString()}`;
}
