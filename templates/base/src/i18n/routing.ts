import { defineRouting } from "next-intl/routing";

import { defaultLocale, localeDetection, locales } from "./config";

export const routing = defineRouting({
  locales,
  defaultLocale,
  // Every URL carries its locale (`/en/products`, `/tr/products`), so each page has exactly one
  // address per language and unprefixed URLs redirect once.
  localePrefix: "always",
  localeDetection,
  // hreflang alternates come from page metadata, which knows which pages exist in which languages
  // and which pages are private. The Proxy's automatic `Link` header would claim alternates for
  // every path, including private and nonexistent ones.
  alternateLinks: false,
});
