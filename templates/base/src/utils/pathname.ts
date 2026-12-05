const absoluteUrl = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** True for absolute URLs (`https://...`, `mailto:...`) and protocol-relative URLs (`//cdn...`). */
export function isExternalHref(href: string): boolean {
  return absoluteUrl.test(href);
}

/** Strips the query string, hash, and trailing slashes, keeping `/` for the root. */
export function normalizePathname(pathname: string): string {
  const path = pathname.split(/[?#]/, 1)[0] ?? "";
  const trimmed = path.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}
