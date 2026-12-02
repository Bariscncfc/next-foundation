// JSON-LD helpers. Structured data must describe what the page visibly shows: never add ratings,
// reviews, prices, or organization details that are not real. Valid markup makes a page eligible for
// rich results; it does not guarantee them.
import type {
  BreadcrumbList,
  ListItem,
  Organization,
  Thing,
  WebSite,
  WithContext,
} from "schema-dts";

import { absoluteUrl, isInternalPath } from "./urls";

export type JsonLd = WithContext<Thing>;

/**
 * Serializes JSON-LD for an inline `<script type="application/ld+json">`. `<`, `>`, and `&` are
 * escaped as Unicode escapes so no value (including user-supplied text) can close the script
 * element or open an HTML comment; U+2028/U+2029 are escaped for older JavaScript parsers. The
 * output is still valid JSON that parses to the same data.
 */
export function serializeJsonLd(data: JsonLd | readonly JsonLd[]): string {
  const json = JSON.stringify(data);
  if (typeof json !== "string") throw new TypeError("JSON-LD data must be serializable.");
  return json
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildWebSiteJsonLd(input: {
  readonly name: string;
  readonly url: string;
  readonly description?: string;
  readonly inLanguage?: string;
}): WithContext<WebSite> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: input.name,
    url: input.url,
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.inLanguage === undefined ? {} : { inLanguage: input.inLanguage }),
  };
}

export function buildOrganizationJsonLd(input: {
  readonly name: string;
  readonly url: string;
  readonly logo?: string;
  readonly sameAs?: readonly string[];
}): WithContext<Organization> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: input.name,
    url: input.url,
    ...(input.logo === undefined ? {} : { logo: input.logo }),
    ...(input.sameAs === undefined || input.sameAs.length === 0
      ? {}
      : { sameAs: [...input.sameAs] }),
  };
}

export interface BreadcrumbJsonLdItem {
  readonly name: string;
  /** Root-relative path of the item. The last item (the current page) may omit it. */
  readonly path?: string;
}

/**
 * `BreadcrumbList` from an explicit, public breadcrumb trail with the same labels the page shows.
 * Items are numbered in order; every item except the last needs a path.
 */
export function buildBreadcrumbListJsonLd(
  siteUrl: string,
  items: readonly BreadcrumbJsonLdItem[],
): WithContext<BreadcrumbList> {
  const elements: ListItem[] = items.map((item, index) => {
    const isLast = index === items.length - 1;
    if (item.path === undefined && !isLast) {
      throw new Error(`Breadcrumb "${item.name}" needs a path unless it is the current page.`);
    }
    if (item.path !== undefined && !isInternalPath(item.path)) {
      throw new Error(`Breadcrumb "${item.name}" must use a root-relative path.`);
    }
    return {
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.path === undefined ? {} : { item: absoluteUrl(siteUrl, item.path) }),
    };
  });
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: elements };
}
