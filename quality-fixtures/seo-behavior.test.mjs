// Behavior of the SEO layer (P10) that must hold without a browser:
//   - absolute and canonical URLs come only from the trusted origin, without tracking parameters,
//     fragments, or trailing slashes, and never from protocol-relative or absolute input;
//   - indexing is an explicit production decision: development, preview, staging, missing or
//     insecure site URLs, and the absence of a decision are always noindex;
//   - page metadata emits canonical, hreflang with x-default, robots, Open Graph, and Twitter, and
//     drops hreflang for noindex pages;
//   - JSON-LD serialization cannot break out of its script element and stays valid JSON;
//   - sitemaps list only explicit, indexable, public routes, once, with hreflang alternates.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource } from "./i18n-harness.mjs";

const urls = await importSource("lib/seo/urls.ts");
const indexing = await importSource("lib/seo/indexing.ts");
const { buildPageMetadata } = await importSource("lib/seo/metadata.ts");
const structured = await importSource("lib/seo/structured-data.ts");
const { buildSitemap, DEFAULT_SITEMAP_EXCLUDED_PREFIXES } =
  await importSource("lib/seo/sitemap.ts");
const { getLanguageAlternates } = await importSource("i18n/seo.server.ts");
const { localizePathname } = await importSource("i18n/paths.ts");

const SITE = "https://www.example.com";
const INDEXABLE = { indexable: true };
const NOT_INDEXABLE = { indexable: false, reason: "non-production-deployment" };

describe("URLs", () => {
  const { absoluteUrl, canonicalUrl, isInternalPath, isTrackingParameter } = urls;

  test("absolute URLs use the trusted origin and drop trailing slashes", () => {
    assert.equal(absoluteUrl(SITE, "/"), SITE);
    assert.equal(absoluteUrl(`${SITE}/ignored/path`, "/en/"), `${SITE}/en`);
    assert.equal(absoluteUrl(SITE, "/tr/products//"), `${SITE}/tr/products`);
  });

  test("only root-relative paths are accepted", () => {
    for (const path of [
      "//evil.example",
      "https://evil.example/x",
      "relative",
      "/\\evil.example",
    ]) {
      assert.equal(isInternalPath(path), false, path);
      assert.throws(() => absoluteUrl(SITE, path), /root-relative/, path);
    }
  });

  test("canonical URLs keep only declared parameters, sorted, and never tracking or fragments", () => {
    assert.equal(canonicalUrl(SITE, "/en/products"), `${SITE}/en/products`);
    const searchParams = new URLSearchParams(
      "utm_source=x&page=2&sort=name&gclid=1&fbclid=2&ref=hn&q=",
    );
    assert.equal(
      canonicalUrl(SITE, "/en/products", { searchParams, meaningfulParams: ["sort", "page", "q"] }),
      `${SITE}/en/products?page=2&sort=name`,
    );
    assert.equal(
      canonicalUrl(SITE, "/en/products", {
        searchParams: { utm_campaign: "spring", page: ["3"] },
        meaningfulParams: ["utm_campaign", "page"],
      }),
      `${SITE}/en/products?page=3`,
    );
    assert.equal(
      canonicalUrl(SITE, "/en/products", { searchParams, meaningfulParams: [] }),
      `${SITE}/en/products`,
    );
    for (const name of ["utm_source", "UTM_MEDIUM", "gclid", "msclkid", "_ga", "ref"]) {
      assert.equal(isTrackingParameter(name), true, name);
    }
    assert.equal(isTrackingParameter("page"), false);
  });
});

describe("indexing policy", () => {
  const { resolveIndexingPolicy, robotsMetadata, NOINDEX_HEADER_VALUE } = indexing;
  const production = {
    nodeEnv: "production",
    deploymentEnv: "production",
    siteIndexing: "index",
    siteUrl: SITE,
  };

  test("a production deployment with an explicit decision and an https URL is indexable", () => {
    assert.deepEqual(resolveIndexingPolicy(production), { indexable: true });
  });

  test("anything else is noindex, with the first failing condition as the reason", () => {
    const cases = [
      [{ nodeEnv: "development" }, "not-production-build"],
      [{ nodeEnv: undefined }, "not-production-build"],
      [{ deploymentEnv: "preview" }, "non-production-deployment"],
      [{ deploymentEnv: "staging" }, "non-production-deployment"],
      [{ deploymentEnv: "development" }, "non-production-deployment"],
      [{ deploymentEnv: undefined }, "non-production-deployment"],
      [{ siteIndexing: undefined }, "indexing-not-enabled"],
      [{ siteIndexing: "noindex" }, "indexing-not-enabled"],
      [{ siteUrl: undefined }, "missing-site-url"],
      [{ siteUrl: "http://www.example.com" }, "insecure-site-url"],
    ];
    for (const [override, reason] of cases) {
      assert.deepEqual(
        resolveIndexingPolicy({ ...production, ...override }),
        { indexable: false, reason },
        JSON.stringify(override),
      );
    }
  });

  test("robots metadata is explicit both ways, and pages can only opt out", () => {
    assert.deepEqual(robotsMetadata(INDEXABLE), { index: true, follow: true });
    assert.deepEqual(robotsMetadata(INDEXABLE, { noindex: true }), { index: false, follow: false });
    assert.deepEqual(robotsMetadata(NOT_INDEXABLE), { index: false, follow: false });
    assert.deepEqual(robotsMetadata(NOT_INDEXABLE, { noindex: false }), {
      index: false,
      follow: false,
    });
    assert.equal(NOINDEX_HEADER_VALUE, "noindex, nofollow");
  });
});

describe("page metadata", () => {
  const base = {
    title: "Pricing",
    description: "Plans and prices.",
    path: "/tr/pricing",
    siteName: "Next Foundation",
    siteUrl: SITE,
    indexing: INDEXABLE,
    languages: getLanguageAlternates("/pricing"),
    openGraphLocale: "tr_TR",
    openGraphAlternateLocales: ["en_US"],
  };

  test("canonical, hreflang with x-default, robots, Open Graph, and Twitter", () => {
    const metadata = buildPageMetadata(base);
    assert.equal(metadata.title, "Pricing");
    assert.deepEqual(metadata.alternates, {
      canonical: `${SITE}/tr/pricing`,
      languages: {
        en: `${SITE}/en/pricing`,
        tr: `${SITE}/tr/pricing`,
        "x-default": `${SITE}/pricing`,
      },
    });
    assert.deepEqual(metadata.robots, { index: true, follow: true });
    assert.deepEqual(metadata.openGraph, {
      type: "website",
      siteName: "Next Foundation",
      title: "Pricing",
      description: "Plans and prices.",
      url: `${SITE}/tr/pricing`,
      locale: "tr_TR",
      alternateLocale: ["en_US"],
    });
    assert.deepEqual(metadata.twitter, {
      card: "summary_large_image",
      title: "Pricing",
      description: "Plans and prices.",
    });
    assert.equal(metadata.twitter.site, undefined, "no invented social account");
  });

  test("the home page's x-default is the bare origin", () => {
    const metadata = buildPageMetadata({
      ...base,
      path: "/en",
      languages: getLanguageAlternates("/"),
    });
    assert.equal(metadata.alternates.canonical, `${SITE}/en`);
    assert.equal(metadata.alternates.languages["x-default"], SITE);
  });

  test("noindex pages keep their canonical but get no hreflang alternates", () => {
    const metadata = buildPageMetadata({ ...base, noindex: true });
    assert.deepEqual(metadata.robots, { index: false, follow: false });
    assert.deepEqual(metadata.alternates, { canonical: `${SITE}/tr/pricing` });
  });

  test("without a trusted site URL there are no absolute URLs at all", () => {
    const metadata = buildPageMetadata({ ...base, siteUrl: undefined, indexing: NOT_INDEXABLE });
    assert.equal(metadata.alternates, undefined);
    assert.equal(metadata.openGraph.url, undefined);
    assert.deepEqual(metadata.robots, { index: false, follow: false });
  });

  test("a page that exists in fewer locales lists only those, and x-default needs the default", () => {
    assert.equal(getLanguageAlternates("/only-tr", ["tr"]), undefined);
    assert.deepEqual(getLanguageAlternates("/x", ["tr", "en"]), {
      tr: "/tr/x",
      en: "/en/x",
      "x-default": "/x",
    });
  });

  test("explicit images are copied to Open Graph and Twitter", () => {
    const image = { url: "/og/pricing.png", width: 1200, height: 630, alt: "Pricing" };
    const metadata = buildPageMetadata({ ...base, images: [image] });
    assert.deepEqual(metadata.openGraph.images, [image]);
    assert.deepEqual(metadata.twitter.images, [image]);
    assert.notEqual(metadata.openGraph.images[0], image);
  });
});

describe("structured data", () => {
  const {
    serializeJsonLd,
    buildWebSiteJsonLd,
    buildOrganizationJsonLd,
    buildBreadcrumbListJsonLd,
  } = structured;

  test("serialization cannot close the script element and round-trips as JSON", () => {
    const data = buildWebSiteJsonLd({
      name: '</script><script>alert("x")</script><!-- & \u2028\u2029',
      url: SITE,
    });
    const json = serializeJsonLd(data);
    assert.doesNotMatch(json, /<|>|&|\u2028|\u2029/);
    assert.match(json, /\\u003c\/script\\u003e/);
    assert.deepEqual(JSON.parse(json), data);
  });

  test("unserializable data fails loudly", () => {
    assert.throws(() => serializeJsonLd(undefined), TypeError);
    const cyclic = { "@context": "https://schema.org", "@type": "Thing" };
    cyclic.self = cyclic;
    assert.throws(() => serializeJsonLd(cyclic), TypeError);
  });

  test("WebSite and Organization contain only what is provided", () => {
    assert.deepEqual(buildWebSiteJsonLd({ name: "Site", url: SITE, inLanguage: "tr" }), {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Site",
      url: SITE,
      inLanguage: "tr",
    });
    assert.deepEqual(buildOrganizationJsonLd({ name: "Org", url: SITE, sameAs: [] }), {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Org",
      url: SITE,
    });
  });

  test("breadcrumbs are numbered, absolute, and reject external or missing paths", () => {
    assert.deepEqual(
      buildBreadcrumbListJsonLd(SITE, [
        { name: "Ana sayfa", path: localizePathname("/", "tr") },
        { name: "Fiyatlar" },
      ]).itemListElement,
      [
        { "@type": "ListItem", position: 1, name: "Ana sayfa", item: `${SITE}/tr` },
        { "@type": "ListItem", position: 2, name: "Fiyatlar" },
      ],
    );
    assert.throws(
      () => buildBreadcrumbListJsonLd(SITE, [{ name: "A" }, { name: "B" }]),
      /needs a path/,
    );
    assert.throws(
      () => buildBreadcrumbListJsonLd(SITE, [{ name: "A", path: "https://evil.example" }]),
      /root-relative/,
    );
  });
});

describe("sitemap", () => {
  const localization = {
    locales: ["en", "tr"],
    localizePath: (path, locale) => localizePathname(path, locale),
    xDefaultPath: (path) => path,
  };
  const options = { siteUrl: SITE, indexing: INDEXABLE, localization };

  test("non-indexable deployments and missing site URLs advertise nothing", () => {
    assert.deepEqual(buildSitemap([{ path: "/" }], { ...options, indexing: NOT_INDEXABLE }), []);
    assert.deepEqual(buildSitemap([{ path: "/" }], { ...options, siteUrl: undefined }), []);
  });

  test("every locale is listed once with hreflang alternates and x-default", () => {
    const entries = buildSitemap([{ path: "/" }, { path: "/" }, { path: "/pricing/" }], options);
    assert.deepEqual(
      entries.map((entry) => entry.url),
      [`${SITE}/en`, `${SITE}/tr`, `${SITE}/en/pricing`, `${SITE}/tr/pricing`],
    );
    assert.deepEqual(entries[0].alternates.languages, {
      en: `${SITE}/en`,
      tr: `${SITE}/tr`,
      "x-default": SITE,
    });
    assert.equal(entries[0].lastModified, undefined, "no invented modification time");
  });

  test("private, API, auth, external, and noindex routes are never listed", () => {
    const entries = buildSitemap(
      [
        { path: "/api/health" },
        { path: "/login" },
        { path: "/account/settings" },
        { path: "/sign-out" },
        { path: "//evil.example" },
        { path: "https://evil.example/" },
        { path: "/drafts", noindex: true },
        { path: "/apiary" },
      ],
      options,
    );
    assert.deepEqual(
      entries.map((entry) => entry.url),
      [`${SITE}/en/apiary`, `${SITE}/tr/apiary`],
    );
    assert.ok(DEFAULT_SITEMAP_EXCLUDED_PREFIXES.includes("/api"));
  });

  test("routes in a subset of locales get no misleading alternates", () => {
    const entries = buildSitemap(
      [{ path: "/tr-only", locales: ["tr", "de"], lastModified: "2026-01-02" }],
      options,
    );
    assert.deepEqual(entries, [{ url: `${SITE}/tr/tr-only`, lastModified: "2026-01-02" }]);
  });

  test("without localization, plain absolute URLs are produced", () => {
    assert.deepEqual(
      buildSitemap([{ path: "/about", priority: 0.5 }], { ...options, localization: undefined }),
      [{ url: `${SITE}/about`, priority: 0.5 }],
    );
  });
});
