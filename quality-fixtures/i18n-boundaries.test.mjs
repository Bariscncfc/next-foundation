// Structural guarantees of the internationalization layer (P10):
//   - next-intl is the only i18n framework, and no competing library is installed;
//   - routes live under `src/app/[locale]`, the locale layout owns `<html lang dir>`, statically
//     generates every locale, and every localized layout and page enables static rendering;
//   - the Proxy excludes API routes, framework internals, and files (robots.txt, sitemap.xml);
//   - the browser receives only scoped message namespaces;
//   - no global mutable locale (Zod configuration, module-level translators);
//   - shared components stay locale-agnostic: English defaults that callers override.
// ESLint fixtures (cases/template) cover the import boundaries; behavior is in i18n-behavior.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, overlayRoot, templateRoot } from "./i18n-harness.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(file, "utf8");
const rel = (file) => path.relative(repoRoot, file);

function sourcesIn(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

const templateSrc = path.join(templateRoot, "src");
const templateSources = sourcesIn(templateSrc);
const overlaySources = hasOverlay ? sourcesIn(path.join(overlayRoot, "src")) : [];
const allSources = [...templateSources, ...overlaySources];
const pkg = JSON.parse(read(path.join(templateRoot, "package.json")));
const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
const isClient = (source) => /^["']use client["']/.test(source);

describe("dependencies", () => {
  test("next-intl 4 is a runtime dependency", () => {
    assert.match(pkg.dependencies["next-intl"] ?? "", /^\^?4\./);
  });

  test("no competing i18n, SEO, or date framework is installed", () => {
    const competing =
      /^(next-i18next|i18next|react-i18next|i18next-.*|react-intl|@formatjs\/.*|@lingui\/.*|next-translate|rosetta|typesafe-i18n|next-seo|moment|moment-timezone|dayjs|luxon)$/;
    assert.deepEqual(
      Object.keys(dependencies).filter((name) => competing.test(name)),
      [],
    );
  });

  test("the next-intl plugin points at the request configuration", () => {
    const nextConfig = read(path.join(templateRoot, "next.config.ts"));
    assert.match(nextConfig, /createNextIntlPlugin\("\.\/src\/i18n\/request\.ts"\)/);
    assert.ok(existsSync(path.join(templateSrc, "i18n/request.ts")));
  });
});

describe("routing", () => {
  const appDir = path.join(templateSrc, "app");

  test("routing uses the central locale list, prefixes every locale, and emits no Link headers", () => {
    const routing = read(path.join(templateSrc, "i18n/routing.ts"));
    assert.match(routing, /locales,/);
    assert.match(routing, /defaultLocale,/);
    assert.match(routing, /localePrefix: "always"/);
    assert.match(routing, /alternateLinks: false/);
  });

  test("the root layout is a pass-through, and the locale layout owns the document", () => {
    const root = read(path.join(appDir, "layout.tsx"));
    assert.match(root, /return children;/);
    assert.doesNotMatch(root, /return \(?\s*<html|<body/);
    const locale = read(path.join(appDir, "[locale]/layout.tsx"));
    assert.match(locale, /<html lang=\{locale\} dir=\{getLocaleDirection\(locale\)\}/);
    assert.match(locale, /export function generateStaticParams\(\)/);
    assert.match(locale, /locales\.map\(\(locale\) => \(\{ locale \}\)\)/);
    assert.doesNotMatch(locale, /export const dynamic\b/);
  });

  test("unknown paths render a localized not-found page; paths outside any locale a root one", () => {
    assert.match(read(path.join(appDir, "[locale]/[...rest]/page.tsx")), /notFound\(\)/);
    assert.ok(existsSync(path.join(appDir, "[locale]/not-found.tsx")));
    const rootNotFound = read(path.join(appDir, "not-found.tsx"));
    assert.match(rootNotFound, /<html lang=\{defaultLocale\}/);
    assert.match(rootNotFound, /index: false/);
    // Next.js also resolves the localized not-found page for invalid `[locale]` values, before a
    // locale is set: server translations there read request headers and fail the static render.
    const localized = read(path.join(appDir, "[locale]/not-found.tsx"));
    assert.ok(isClient(localized), "[locale]/not-found.tsx must be a Client Component");
    assert.doesNotMatch(localized, /next-intl\/server|generateMetadata/);
    assert.match(localized, /useTranslations\("errors\.notFound"\)/);
  });

  test("no loading boundary wraps every localized route", () => {
    // A loading boundary above all pages streams every response, so `notFound()` and `redirect()`
    // would answer 200 instead of 404 or 307. Loading UI belongs to the segments that need it.
    assert.ok(!existsSync(path.join(appDir, "loading.tsx")));
    assert.ok(!existsSync(path.join(appDir, "[locale]/loading.tsx")));
    if (hasOverlay) {
      assert.ok(!existsSync(path.join(overlayRoot, "src/app/[locale]/loading.tsx")));
    }
  });

  test("routes other than API, metadata, and global files live under [locale]", () => {
    const allowedAtRoot = new Set([
      "layout.tsx",
      "not-found.tsx",
      "global-error.tsx",
      "robots.ts",
      "sitemap.ts",
      "favicon.ico",
      "icon.svg",
      "apple-icon.png",
      "[locale]",
      "api",
    ]);
    for (const root of [appDir, ...(hasOverlay ? [path.join(overlayRoot, "src/app")] : [])]) {
      for (const entry of readdirSync(root)) {
        assert.ok(allowedAtRoot.has(entry), `${rel(path.join(root, entry))} is outside [locale]`);
      }
    }
  });

  test("every localized layout and page enables static rendering for its locale", () => {
    const localized = allSources.filter(
      (file) =>
        file.includes(`${path.sep}app${path.sep}[locale]${path.sep}`) &&
        /^(page|layout)\.tsx$/.test(path.basename(file)),
    );
    assert.ok(localized.length >= (hasOverlay ? 10 : 3));
    for (const file of localized) {
      const source = read(file);
      if (isClient(source)) continue;
      assert.match(source, /await resolveRequestLocale\(params\)/, rel(file));
    }
  });

  test("route props are declared explicitly, not through the typegen-only globals", () => {
    const routeFiles = allSources.filter((file) =>
      /^(page|layout|default|not-found)\.tsx$/.test(path.basename(file)),
    );
    for (const file of routeFiles) {
      assert.doesNotMatch(read(file), /\b(PageProps|LayoutProps)</, rel(file));
    }
  });

  test("loading boundaries translate on the client, so they never force dynamic rendering", () => {
    // Next.js renders loading.tsx outside the layout's request scope: a server translation there
    // falls back to request headers and turns every page below it dynamic.
    for (const file of allSources.filter((file) => path.basename(file) === "loading.tsx")) {
      const source = read(file);
      if (!/next-intl/.test(source)) continue;
      assert.ok(isClient(source), `${rel(file)} must be a Client Component`);
      assert.doesNotMatch(source, /next-intl\/server/, rel(file));
    }
  });

  test("the Proxy matcher skips API routes, framework internals, and files", () => {
    const proxy = read(path.join(templateSrc, "proxy.ts"));
    assert.match(proxy, /matcher: \["\/\(\(\?!api\|_next\|_vercel\|\.\*\\\\\.\.\*\)\.\*\)"\]/);
    assert.match(proxy, /createLocaleProxy\(/);
  });

  test("localized routes link through the i18n navigation APIs", () => {
    for (const file of allSources) {
      if (!file.includes(`${path.sep}[locale]${path.sep}`) && !file.includes("features")) continue;
      const source = read(file);
      assert.doesNotMatch(source, /from ["']next\/link["']/, `${rel(file)} imports next/link`);
      assert.doesNotMatch(
        source,
        /import \{[^}]*\b(useRouter|usePathname|redirect)\b[^}]*\} from ["']next\/navigation["']/,
        `${rel(file)} uses unlocalized navigation`,
      );
    }
  });
});

describe("messages and request configuration", () => {
  test("the request configuration sets an explicit time zone and reports missing messages", () => {
    const source = read(path.join(templateSrc, "i18n/request.ts"));
    assert.match(source, /timeZone: defaultTimeZone/);
    assert.match(source, /formats,/);
    assert.match(source, /!isProduction && error\.code === IntlErrorCode\.MISSING_MESSAGE\) throw/);
    assert.match(source, /mergeMessages\(await loadMessages\(defaultLocale\), messages\)/);
  });

  test("the browser receives only scoped namespaces", () => {
    const layout = read(path.join(templateSrc, "app/[locale]/layout.tsx"));
    assert.match(layout, /pickMessages\(messages, rootClientNamespaces\)/);
    assert.doesNotMatch(layout, /<NextIntlClientProvider(?![^>]*messages=)/);
    const owners = ["app/[locale]/layout.tsx", "providers/client-messages-provider.tsx"];
    for (const file of allSources) {
      const source = read(file);
      if (owners.some((owner) => file.endsWith(owner))) continue;
      assert.doesNotMatch(
        source,
        /<NextIntlClientProvider\b/,
        `${rel(file)}: use ClientMessagesProvider with explicit namespaces`,
      );
    }
    const provider = read(path.join(templateSrc, "providers/client-messages-provider.tsx"));
    assert.match(
      provider,
      /messages=\{pickMessages\(messages, \[\.\.\.rootClientNamespaces, \.\.\.namespaces\]\)\}/,
    );
  });

  test("message type safety comes from the English catalogs", () => {
    const declaration = read(path.join(templateSrc, "i18n/next-intl.d.ts"));
    assert.match(declaration, /Locale: Locale/);
    assert.match(declaration, /Messages: Messages/);
    assert.match(declaration, /Formats: typeof formats/);
  });
});

describe("no global mutable locale", () => {
  test("Zod's global configuration is never set", () => {
    for (const file of allSources) {
      assert.doesNotMatch(read(file), /\bz\.config\(/, rel(file));
    }
  });

  test("translators and validators are never created at module scope", () => {
    for (const file of allSources) {
      for (const line of read(file).split("\n")) {
        assert.doesNotMatch(
          line,
          /^(?:export )?const \w+ = (?:await )?(?:getTranslations|createTranslator|createLocalizedValidators|createValidationErrorMap)\(/,
          rel(file),
        );
      }
    }
  });
});

describe("locale-agnostic shared components", () => {
  test("shared components and layouts have English defaults that callers override", () => {
    const expectations = [
      ["components/ui/dialog.tsx", /closeLabel = "Close"/],
      ["components/ui/sheet.tsx", /closeLabel = "Close"/],
      ["components/ui/sidebar.tsx", /label = "Toggle Sidebar"/],
      ["components/layouts/app-shell.tsx", /skipLinkLabel/],
      ["components/layouts/public-layout.tsx", /labels\?: Partial<PublicLayoutLabels>|labels\?:/],
      ["components/layouts/dashboard-layout.tsx", /labels\?:/],
      ["components/shared/theme-switcher.tsx", /labels\?: Partial<ThemeSwitcherLabels>/],
      ["components/shared/data-table/data-table-pagination.tsx", /labels\?: Partial</],
      ["components/shared/feedback/error-state.tsx", /referenceLabel = "Reference:"/],
    ];
    for (const [file, pattern] of expectations) {
      assert.match(read(path.join(templateSrc, file)), pattern, file);
    }
  });

  test("shared UI never imports next-intl, except the language switcher", () => {
    for (const dir of ["components/ui", "components/layouts", "components/shared"]) {
      for (const file of sourcesIn(path.join(templateSrc, dir))) {
        if (file.endsWith("language-switcher.tsx")) continue;
        assert.doesNotMatch(read(file), /from ["']next-intl/, rel(file));
      }
    }
  });

  test("the language switcher keeps the page, query, and fragment, and is accessible", () => {
    const source = read(path.join(templateSrc, "components/shared/language-switcher.tsx"));
    assert.match(source, /from "@\/i18n\/navigation"/);
    assert.match(
      source,
      /router\.replace\(`\$\{pathname\}\$\{search\}\$\{hash\}`, \{ locale: next/,
    );
    assert.match(source, /aria-label=/);
    assert.match(source, /aria-current=/);
    assert.match(source, /lang=\{option\}/);
    assert.doesNotMatch(source, /useSearchParams/, "no Suspense boundary or dynamic rendering");
    // The locale layout remounts on a switch, so focus is moved to the new trigger explicitly.
    assert.match(source, /requestFocusAfterSwitch\(\);\s+startTransition/);
    assert.match(source, /takeFocusRequest\(\)\) trigger\.focus\(\)/);
  });

  test("global-error stays dependency-free because it replaces the root layout", () => {
    // No provider or request configuration exists there: only the locale list and statically
    // bundled messages, none of which may reach next-intl.
    const source = read(path.join(templateSrc, "app/global-error.tsx"));
    assert.doesNotMatch(source, /next-intl/);
    const i18nImports = [...source.matchAll(/from "@\/i18n\/([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(i18nImports.toSorted(), ["config", "global-error-messages"]);
    for (const file of ["config.ts", "global-error-messages.ts", "paths.ts"]) {
      const module = read(path.join(templateSrc, "i18n", file));
      assert.doesNotMatch(
        module,
        /from ["'](next-intl|use-intl)|from ["']\.\/(navigation|request|routing|labels)["']/,
        file,
      );
    }
  });
});

describe("the template ships no playground i18n demo", () => {
  test("no showcase route or route-local messages in the template", () => {
    assert.ok(!existsSync(path.join(templateSrc, "app/[locale]/showcase")));
    for (const file of templateSources) {
      assert.doesNotMatch(read(file), /_messages\//, rel(file));
    }
  });
});
