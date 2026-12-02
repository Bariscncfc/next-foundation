// A thin builder over the Next.js Metadata API. It returns a plain `Metadata` object, so pages can
// spread, extend, or override anything it produces (`{ ...buildPageMetadata(...), category: "x" }`).
import type { Metadata } from "next";

import { type IndexingPolicy, robotsMetadata } from "./indexing";
import { absoluteUrl, canonicalUrl, type CanonicalUrlOptions } from "./urls";

export interface SocialImage {
  /** Absolute URL, or a root-relative path resolved against `metadataBase`. */
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

export interface PageMetadataInput {
  /** Page title; the root layout's title template wraps it. Omit to keep the default title. */
  readonly title?: string;
  readonly description?: string;
  /** The page's own path (already localized when the app uses locale prefixes). */
  readonly path: string;
  readonly siteName: string;
  /** Trusted origin. Without it, no canonical, hreflang, or `og:url` is emitted. */
  readonly siteUrl: string | undefined;
  readonly indexing: IndexingPolicy;
  /** Private, utility, or playground page: always `noindex`, never listed in hreflang alternates. */
  readonly noindex?: boolean;
  /** Equivalent pages by hreflang code, including this page and optionally `x-default`. */
  readonly languages?: Readonly<Record<string, string>>;
  /** `og:locale` and `og:locale:alternate` values (`en_US`). */
  readonly openGraphLocale?: string;
  readonly openGraphAlternateLocales?: readonly string[];
  readonly openGraphType?: "website" | "article";
  /**
   * Explicit sharing images. Omit to use the segment's `opengraph-image` file convention, which
   * Next.js adds to `og:image` automatically.
   */
  readonly images?: readonly SocialImage[];
  readonly canonical?: CanonicalUrlOptions;
}

export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const { siteUrl, title, description } = input;
  const url =
    siteUrl === undefined ? undefined : canonicalUrl(siteUrl, input.path, input.canonical);
  const languages =
    siteUrl === undefined || input.noindex === true || input.languages === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(input.languages).map(([hreflang, path]) => [
            hreflang,
            absoluteUrl(siteUrl, path),
          ]),
        );
  const socialTitle = title ?? input.siteName;
  const images = input.images?.map((image) => ({ ...image }));

  return {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(url === undefined
      ? {}
      : { alternates: { canonical: url, ...(languages ? { languages } : {}) } }),
    robots: robotsMetadata(input.indexing, { noindex: input.noindex }),
    openGraph: {
      type: input.openGraphType ?? "website",
      siteName: input.siteName,
      title: socialTitle,
      ...(description === undefined ? {} : { description }),
      ...(url === undefined ? {} : { url }),
      ...(input.openGraphLocale === undefined ? {} : { locale: input.openGraphLocale }),
      ...(input.openGraphAlternateLocales && input.openGraphAlternateLocales.length > 0
        ? { alternateLocale: [...input.openGraphAlternateLocales] }
        : {}),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      ...(description === undefined ? {} : { description }),
      ...(images ? { images } : {}),
    },
  };
}
