// Behavior of the internationalization layer (P10) that must hold without a browser:
//   - locale prefixes are split and added without double prefixes, keeping query strings and
//     fragments;
//   - the Proxy redirects unprefixed and unsupported paths with the real next-intl middleware,
//     preserves query strings, never loops, runs authorization only on localized paths, keeps the
//     visitor's locale in auth redirects, and adds the configured response headers everywhere;
//   - localized `returnTo` targets cannot point at sign-in or sign-out routes;
//   - message merging (the production fallback) and scoped client payloads;
//   - ICU formatting of dates, numbers, currency, relative time, lists, and plurals with an
//     explicit time zone;
//   - localized validation without global state, with caller messages winning and backend codes
//     mapped to display messages.
// Components are covered by the type-check, lint fixtures, structure tests, and the production build.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importSource, loadCatalogs, loadI18nPackages } from "./i18n-harness.mjs";

const config = await importSource("i18n/config.ts");
const paths = await importSource("i18n/paths.ts");
const messages = await importSource("i18n/messages.ts");
const navigation = await importSource("i18n/navigation.ts");
const navigationLayouts = await importSource("i18n/navigation.layouts.ts");
const { formats } = await importSource("i18n/formats.ts");
const { createLocaleProxy } = await importSource("i18n/proxy.ts");
const { evaluateAuthProxyRequest } = await importSource("lib/auth/server/proxy.ts");
const { resolveAuthCookieConfig } = await importSource("lib/auth/server/cookies.ts");
const { sanitizeRedirectPath, buildLoginRedirectUrl } = await importSource("lib/auth/redirects.ts");
const validation = await importSource("i18n/validation.ts");
const { dateOnlyToUtcDate } = await importSource("utils/dates.ts");
const { formatFileSize, validateFiles } = await importSource("lib/forms/files.ts");
const { mapFieldErrors } = await importSource("lib/forms/field-errors.api.ts");
const { nextIntl, nextServer, z } = await loadI18nPackages();
const { NextRequest } = nextServer;

const catalogs = {
  en: await loadCatalogs("en"),
  tr: await loadCatalogs("tr"),
};

function translator(locale, namespace) {
  return nextIntl.createTranslator({
    locale,
    messages: catalogs[locale],
    namespace,
    formats,
    timeZone: config.defaultTimeZone,
  });
}

function formatter(locale) {
  return nextIntl.createFormatter({ locale, formats, timeZone: config.defaultTimeZone });
}

const ORIGIN = "https://example.com";
const request = (pathname, headers = {}) => new NextRequest(`${ORIGIN}${pathname}`, { headers });
const location = (response) => response.headers.get("location")?.replace(ORIGIN, "") ?? null;

describe("locale configuration", () => {
  test("every locale has a definition, and the default is supported", () => {
    assert.ok(config.locales.includes(config.defaultLocale));
    for (const locale of config.locales) {
      assert.ok(config.localeDefinitions[locale].nativeName.length > 0, locale);
      assert.equal(config.getLocaleDirection(locale), "ltr", locale);
      assert.match(config.localeDefinitions[locale].openGraphLocale, /^[a-z]{2}_[A-Z]{2}$/);
    }
    assert.equal(config.defaultTimeZone, "UTC");
  });

  test("isLocale accepts only supported tags, case-sensitively", () => {
    assert.equal(config.isLocale("tr"), true);
    for (const value of ["TR", "de", "", "en-US", undefined, null, 1, "__proto__"]) {
      assert.equal(config.isLocale(value), false, String(value));
    }
  });
});

describe("locale prefixes", () => {
  const { splitLocaleFromPathname, localizePathname, localizePathnameForAllLocales } = paths;

  test("splitting returns the logical pathname", () => {
    assert.deepEqual(splitLocaleFromPathname("/tr/products/42"), {
      locale: "tr",
      pathname: "/products/42",
    });
    assert.deepEqual(splitLocaleFromPathname("/en"), { locale: "en", pathname: "/" });
    assert.deepEqual(splitLocaleFromPathname("/products"), {
      locale: undefined,
      pathname: "/products",
    });
    assert.deepEqual(splitLocaleFromPathname("/trending"), {
      locale: undefined,
      pathname: "/trending",
    });
  });

  test("localizing keeps query strings and fragments and never double-prefixes", () => {
    assert.equal(localizePathname("/", "tr"), "/tr");
    assert.equal(localizePathname("/products?page=2#top", "tr"), "/tr/products?page=2#top");
    assert.equal(localizePathname("/en/products", "tr"), "/tr/products");
    assert.equal(localizePathname("/tr", "tr"), "/tr");
    assert.equal(localizePathname("?q=1", "en"), "/en?q=1");
    assert.deepEqual(localizePathnameForAllLocales("/login"), ["/en/login", "/tr/login"]);
  });

  test("navigation helpers localize internal hrefs only", () => {
    const { localizeHref } = navigation;
    const { localizeNavGroups, localizeBreadcrumbs } = navigationLayouts;
    assert.equal(localizeHref("/settings?tab=1", "tr"), "/tr/settings?tab=1");
    assert.equal(localizeHref("/", "en"), "/en");
    assert.equal(localizeHref("https://nextjs.org/docs", "tr"), "https://nextjs.org/docs");
    assert.equal(localizeHref("mailto:team@example.com", "tr"), "mailto:team@example.com");

    const [group] = localizeNavGroups(
      [
        {
          title: "Main",
          items: [
            { title: "Home", href: "/" },
            { title: "Docs", href: "https://nextjs.org", external: true },
            { title: "Settings", items: [{ title: "Profile", href: "/settings/profile" }] },
          ],
        },
      ],
      "tr",
    );
    assert.equal(group.items[0].href, "/tr");
    assert.equal(group.items[0].items, undefined, "no empty submenu is added");
    assert.equal(group.items[1].href, "https://nextjs.org");
    assert.equal(group.items[2].items[0].href, "/tr/settings/profile");
    assert.deepEqual(
      localizeBreadcrumbs([{ label: "Home", href: "/" }, { label: "Current" }], "tr"),
      [{ label: "Home", href: "/tr" }, { label: "Current" }],
    );
  });
});

describe("Proxy: locale routing", () => {
  const proxy = createLocaleProxy();

  test("unprefixed paths redirect by cookie, then Accept-Language, then the default", () => {
    assert.equal(location(proxy(request("/", { cookie: "NEXT_LOCALE=tr" }))), "/tr");
    assert.equal(location(proxy(request("/", { "accept-language": "tr-TR,tr;q=0.9" }))), "/tr");
    assert.equal(location(proxy(request("/", { "accept-language": "de-DE" }))), "/en");
    assert.equal(location(proxy(request("/"))), "/en");
  });

  test("redirects keep the query string", () => {
    const response = proxy(request("/products?page=2&sort=name"));
    assert.equal(response.status, 307);
    assert.equal(location(response), "/en/products?page=2&sort=name");
  });

  test("localized paths render without a redirect, so there is no loop", () => {
    for (const pathname of ["/en", "/tr", "/tr/products?page=2", "/en/does-not-exist"]) {
      const response = proxy(request(pathname, { "accept-language": "tr" }));
      assert.equal(location(response), null, pathname);
      assert.notEqual(response.status, 307, pathname);
    }
  });

  test("an unsupported prefix is treated as a path in the detected locale (then a 404)", () => {
    assert.equal(location(proxy(request("/de/products"))), "/en/de/products");
    assert.equal(location(proxy(request("/EN/products"))), "/en/products");
  });
});

describe("Proxy: authorization and headers", () => {
  const cookieConfig = resolveAuthCookieConfig({ isProduction: false });
  const calls = [];
  const proxy = createLocaleProxy({
    authorize: (input) => {
      calls.push(input);
      return evaluateAuthProxyRequest(input, {
        cookieConfig,
        loginPath: "/login",
        protectedPrefixes: ["/dashboard"],
        guestOnlyPrefixes: ["/login"],
      });
    },
    responseHeaders: () => ({ "X-Robots-Tag": "noindex, nofollow" }),
  });
  const session = `${cookieConfig.sessionCookieName}=opaque`;

  test("a protected localized route redirects to the localized login with a localized returnTo", () => {
    const response = proxy(request("/tr/dashboard?tab=1"));
    assert.equal(location(response), "/tr/login?returnTo=%2Ftr%2Fdashboard%3Ftab%3D1");
    const last = calls.at(-1);
    assert.equal(last.pathname, "/dashboard");
    assert.equal(last.locale, "tr");
    assert.equal(last.returnTo, "/tr/dashboard?tab=1");
  });

  test("locale detection never bypasses authorization", () => {
    calls.length = 0;
    // An unprefixed request is only localized; the follow-up request is authorized.
    const first = proxy(request("/dashboard", { cookie: "NEXT_LOCALE=tr" }));
    assert.equal(location(first), "/tr/dashboard");
    assert.equal(calls.length, 0, "authorization runs on the localized follow-up request");
    const second = proxy(request("/tr/dashboard", { cookie: "NEXT_LOCALE=tr" }));
    assert.equal(location(second), "/tr/login?returnTo=%2Ftr%2Fdashboard");
    // Accept-Language does not change access to an explicitly localized route.
    const english = proxy(request("/en/dashboard", { "accept-language": "tr" }));
    assert.equal(location(english), "/en/login?returnTo=%2Fen%2Fdashboard");
  });

  test("signed-in visitors pass protected routes and leave guest-only routes in their locale", () => {
    assert.equal(location(proxy(request("/tr/dashboard", { cookie: session }))), null);
    assert.equal(location(proxy(request("/tr/login", { cookie: session }))), "/tr");
    assert.equal(location(proxy(request("/en/login"))), null);
  });

  test("response headers are added to rendered pages and to every redirect", () => {
    for (const pathname of ["/", "/en", "/tr/dashboard", "/products?x=1"]) {
      assert.equal(
        proxy(request(pathname)).headers.get("x-robots-tag"),
        "noindex, nofollow",
        pathname,
      );
    }
  });
});

describe("localized redirect targets", () => {
  test("localized sign-in and sign-out paths are never redirect targets", () => {
    for (const target of ["/tr/logout", "/en/login?returnTo=/x", "/tr/sign-out/", "/en/signin"]) {
      assert.equal(sanitizeRedirectPath(target, { fallback: "/tr" }), "/tr", target);
    }
    assert.equal(
      sanitizeRedirectPath("/tr/login", { allowLoginPaths: true, fallback: "/" }),
      "/tr/login",
    );
    assert.equal(sanitizeRedirectPath("/tr/logout", { allowLoginPaths: true }), "/");
  });

  test("localized content paths and look-alike segments still work", () => {
    assert.equal(sanitizeRedirectPath("/tr/dashboard?tab=1#a"), "/tr/dashboard?tab=1#a");
    assert.equal(sanitizeRedirectPath("/trending/login-tips"), "/trending/login-tips");
    assert.equal(sanitizeRedirectPath("/en/loginhelp"), "/en/loginhelp");
  });

  test("a localized login path is blocked in returnTo, avoiding loops", () => {
    assert.equal(buildLoginRedirectUrl("/tr/login", "/tr/login?returnTo=/x"), "/tr/login");
    assert.equal(
      buildLoginRedirectUrl("/tr/login", "/tr/settings"),
      "/tr/login?returnTo=%2Ftr%2Fsettings",
    );
  });
});

describe("messages", () => {
  test("the production fallback fills missing keys from the default locale without mutation", () => {
    const base = { common: { save: "Save", cancel: "Cancel" }, home: { title: "Home" } };
    const partial = { common: { save: "Kaydet" } };
    const merged = messages.mergeMessages(base, partial);
    assert.deepEqual(merged, {
      common: { save: "Kaydet", cancel: "Cancel" },
      home: { title: "Home" },
    });
    assert.equal(base.common.save, "Save");
    assert.deepEqual(partial, { common: { save: "Kaydet" } });
  });

  test("merging ignores prototype keys", () => {
    const hostile = JSON.parse('{"__proto__": {"polluted": true}, "constructor": {"x": 1}}');
    const merged = messages.mergeMessages({ a: "A" }, hostile);
    assert.equal({}.polluted, undefined);
    assert.equal(merged.polluted, undefined);
    assert.equal(Object.hasOwn(merged, "constructor"), false);
  });

  test("scoped client payloads contain only the requested namespaces", () => {
    const picked = messages.pickMessages(catalogs.tr, ["navigation", "forms"]);
    assert.deepEqual(Object.keys(picked).sort(), ["forms", "navigation"]);
    assert.equal(picked.navigation, catalogs.tr.navigation);
  });

  test("missing messages are reported, never silently rendered", () => {
    const errors = [];
    const t = nextIntl.createTranslator({
      locale: "en",
      messages: { common: {} },
      namespace: "common",
      onError: (error) => errors.push(error.code),
      getMessageFallback: ({ namespace, key }) => `${namespace}.${key}`,
    });
    assert.equal(t("missing"), "common.missing");
    assert.deepEqual(errors, ["MISSING_MESSAGE"]);
  });

  test("templated layout labels keep their placeholder for the component to fill", () => {
    assert.equal(
      translator("tr", "navigation")("submenu", { title: "{title}" }),
      "{title} sayfaları",
    );
  });
});

describe("ICU formatting with an explicit time zone", () => {
  // 23:30 UTC on March 9: still March 9 in UTC, already March 10 east of UTC.
  const instant = new Date("2026-03-09T23:30:00.000Z");

  test("dates use the shared UTC zone, so server and browser agree", () => {
    assert.equal(formatter("en").dateTime(instant, "long"), "March 9, 2026");
    assert.equal(formatter("tr").dateTime(instant, "long"), "9 Mart 2026");
    assert.match(formatter("en").dateTime(instant, "dateTime"), /Mar 9, 2026.*11:30/);
    assert.match(formatter("tr").dateTime(instant, "dateTime"), /9 Mar 2026.*23:30/);
  });

  test("date-only values never shift by a day, whatever the runtime zone", () => {
    const previous = process.env.TZ;
    try {
      for (const zone of ["Pacific/Kiritimati", "America/Los_Angeles", "UTC"]) {
        process.env.TZ = zone;
        const date = dateOnlyToUtcDate("2026-03-09");
        assert.equal(date.toISOString(), "2026-03-09T00:00:00.000Z", zone);
        assert.equal(formatter("en").dateTime(date, "dateOnly"), "Mar 9, 2026", zone);
      }
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
    assert.equal(dateOnlyToUtcDate("0099-01-01").getUTCFullYear(), 99);
    assert.throws(() => dateOnlyToUtcDate("2026-02-30"), RangeError);
  });

  test("numbers, percentages, and compact notation follow the locale", () => {
    assert.equal(formatter("en").number(1234.567, "decimal"), "1,234.57");
    assert.equal(formatter("tr").number(1234.567, "decimal"), "1.234,57");
    assert.equal(formatter("en").number(0.425, "percent"), "42.5%");
    assert.equal(formatter("tr").number(0.425, "percent"), "%42,5");
    assert.equal(formatter("en").number(1_500_000, "compact"), "1.5M");
  });

  test("currency keeps the amount's ISO code; the locale only changes presentation", () => {
    const eur = { style: "currency", currency: "EUR" };
    const tryCurrency = { style: "currency", currency: "TRY" };
    assert.equal(formatter("en").number(1234.5, eur), "€1,234.50");
    assert.match(formatter("tr").number(1234.5, eur), /^€1\.234,50$/);
    assert.match(formatter("tr").number(1234.5, tryCurrency), /^₺1\.234,50$/);
    assert.match(formatter("en").number(1234.5, tryCurrency), /TRY\s?1,234\.50/);
  });

  test("relative time and lists use an explicit reference time and the locale's grammar", () => {
    const now = new Date("2026-03-12T23:30:00.000Z");
    assert.equal(formatter("en").relativeTime(instant, now), "3 days ago");
    assert.equal(formatter("tr").relativeTime(instant, now), "3 gün önce");
    assert.equal(formatter("en").list(["A", "B", "C"], "and"), "A, B, and C");
    assert.equal(formatter("tr").list(["A", "B", "C"], "and"), "A, B ve C");
  });

  test("plurals use each locale's categories", () => {
    const en = translator("en", "validation");
    const tr = translator("tr", "validation");
    assert.equal(en("file.tooMany", { max: 1 }), "Select at most 1 file.");
    assert.equal(en("file.tooMany", { max: 3 }), "Select at most 3 files.");
    assert.equal(tr("file.tooMany", { max: 3 }), "En fazla 3 dosya seçin.");
    assert.equal(tr("number.min", { min: 1500 }), "1.500 veya daha büyük bir değer girin.");
  });
});

describe("localized validation", () => {
  const issues = (result) => (result.success ? [] : result.error.issues.map((i) => i.message));

  test("the per-parse error map localizes Zod's built-in checks", () => {
    const schema = z.object({
      name: z.string().min(3),
      email: z.email(),
      tags: z.array(z.string()).max(2),
    });
    const input = { name: "ab", email: "nope", tags: ["a", "b", "c"] };
    for (const [locale, expected] of [
      [
        "en",
        [
          "Enter at least 3 characters.",
          "Enter a valid email address.",
          "Select at most 2 options.",
        ],
      ],
      [
        "tr",
        [
          "En az 3 karakter girin.",
          "Geçerli bir e-posta adresi girin.",
          "En fazla 2 seçenek seçin.",
        ],
      ],
    ]) {
      const error = validation.createValidationErrorMap(translator(locale, "validation"));
      assert.deepEqual(issues(schema.safeParse(input, { error })), expected, locale);
    }
    const tr = validation.createValidationErrorMap(translator("tr", "validation"));
    assert.deepEqual(issues(z.object({ name: z.string() }).safeParse({}, { error: tr })), [
      "Bu alan zorunludur.",
    ]);
  });

  test("schema messages win, and no global Zod configuration holds a locale", () => {
    const error = validation.createValidationErrorMap(translator("tr", "validation"));
    const schema = z.string().min(3, "custom message");
    assert.deepEqual(issues(schema.safeParse("a", { error })), ["custom message"]);
    // Concurrent requests in different locales do not leak into each other.
    const en = validation.createValidationErrorMap(translator("en", "validation"));
    const plain = z.string().min(5);
    assert.deepEqual(issues(plain.safeParse("a", { error })), ["En az 5 karakter girin."]);
    assert.deepEqual(issues(plain.safeParse("a", { error: en })), ["Enter at least 5 characters."]);
    assert.notDeepEqual(issues(plain.safeParse("a")), ["En az 5 karakter girin."]);
  });

  test("localized P9 builders use localized defaults, and caller messages win", () => {
    const tr = validation.createLocalizedValidators(translator("tr", "validation"), "tr");
    assert.deepEqual(issues(tr.numberInput({ min: 10 }).safeParse("")), ["Bir sayı girin."]);
    assert.deepEqual(issues(tr.numberInput({ min: 10 }).safeParse("abc")), [
      "Geçerli bir sayı girin.",
    ]);
    assert.deepEqual(issues(tr.numberInput({ min: 10 }).safeParse("2")), [
      "10 veya daha büyük bir değer girin.",
    ]);
    assert.deepEqual(issues(tr.numberInput({ integer: true }).safeParse("1.5")), [
      "Bir tam sayı girin.",
    ]);
    assert.deepEqual(
      issues(tr.numberInput({ messages: { required: "Adet gerekli." } }).safeParse("")),
      ["Adet gerekli."],
    );
    assert.deepEqual(issues(tr.dateOnlyInput({ min: "2026-03-09" }).safeParse("2026-03-01")), [
      "9 Mar 2026 veya sonrasını seçin.",
    ]);
    assert.deepEqual(
      issues(tr.dateRangeInput().safeParse({ from: "2026-03-09", to: "2026-03-01" })),
      ["Bitiş tarihi, başlangıç tarihiyle aynı gün veya daha sonra olmalıdır."],
    );
  });

  test("file messages are localized and sizes use the locale's number format", () => {
    assert.equal(formatFileSize(1.5 * 1024 * 1024), "1.5 MB");
    assert.equal(formatFileSize(1.5 * 1024 * 1024, "tr"), "1,5 MB");
    const messagesTr = validation.fileValidationMessages(translator("tr", "validation"), "tr");
    const file = {
      name: "rapor.pdf",
      size: 3 * 1024 * 1024,
      type: "application/pdf",
      lastModified: 1,
    };
    const result = validateFiles([file], { maxSizeBytes: 1.5 * 1024 * 1024 }, [], messagesTr);
    assert.deepEqual(
      result.rejected.map((rejection) => [rejection.code, rejection.message]),
      [["file-too-large", "rapor.pdf, 1,5 MB sınırından büyük."]],
    );
  });

  test("backend error codes map to localized messages; unknown codes keep the backend text", () => {
    const messageForCode = validation.createFieldErrorCodeMessages(translator("tr", "validation"));
    assert.equal(messageForCode("already_exists"), "Bu değer zaten kullanılıyor.");
    for (const code of ["unknown", "__proto__", "toString", "constructor", ""]) {
      assert.equal(messageForCode(code), undefined, code);
    }
    const mapped = mapFieldErrors(
      [
        { field: "email", message: "Email taken", code: "already_exists" },
        { field: "name", message: "Backend says no", code: "custom_rule" },
      ],
      { fields: ["email", "name"], messageForCode },
    );
    assert.deepEqual(
      mapped.fieldErrors.map((error) => [error.name, error.message]),
      [
        ["email", "Bu değer zaten kullanılıyor."],
        ["name", "Backend says no"],
      ],
    );
  });
});
