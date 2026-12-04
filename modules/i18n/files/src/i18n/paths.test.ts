import { describe, expect, it } from "vitest";

import {
  localizePathname,
  localizePathnameForAllLocales,
  splitLocaleFromPathname,
} from "@/i18n/paths";

describe("locale path helpers", () => {
  it("splits and re-prefixes locale segments without doubling", () => {
    expect(splitLocaleFromPathname("/tr/products")).toEqual({
      locale: "tr",
      pathname: "/products",
    });
    expect(localizePathname("/products?page=2#top", "tr")).toBe("/tr/products?page=2#top");
    expect(localizePathname("/en/products", "tr")).toBe("/tr/products");
  });

  it("produces every supported locale variant", () => {
    expect(localizePathnameForAllLocales("/login")).toEqual(["/en/login", "/tr/login"]);
  });
});
