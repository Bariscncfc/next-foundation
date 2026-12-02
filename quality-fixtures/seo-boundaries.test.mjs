// Structural guarantees of the SEO layer (P10):
//   - the Next.js Metadata API is used directly (no next-seo), and schema-dts is types only;
//   - absolute URLs come from the trusted site configuration, never from request headers;
//   - JSON-LD is rendered only through the escaping `JsonLd` component;
//   - robots.txt, the sitemap, the root layout, and the Proxy follow the indexing policy, and the
//     environment defaults to noindex;
//   - the Open Graph image fetches no fonts or remote assets;
//   - no invented organization details or social accounts;
//   - playground routes are noindex and never listed.
// ESLint fixtures (cases/template) cover the SEO import rules; behavior is in seo-behavior.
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
const readTemplate = (file) => read(path.join(templateSrc, file));

describe("dependencies", () => {
  test("schema-dts is a development dependency used for types only", () => {
    assert.ok(pkg.devDependencies["schema-dts"], "schema-dts is a devDependency");
    assert.equal(pkg.dependencies["schema-dts"], undefined);
    for (const file of allSources) {
      for (const match of read(file).matchAll(/^import (type )?.*from "schema-dts";$/gm)) {
        assert.ok(match[1], `${rel(file)} imports schema-dts values`);
      }
    }
  });

  test("the Metadata API is used directly", () => {
    assert.equal(pkg.dependencies["next-seo"], undefined);
    for (const file of allSources) {
      assert.doesNotMatch(read(file), /from ["']next-seo/, rel(file));
    }
  });
});

describe("trusted URLs", () => {
  test("the site URL comes from validated configuration, as an origin", () => {
    const site = readTemplate("config/site.ts");
    assert.match(site, /new URL\(clientEnv\.NEXT_PUBLIC_APP_URL\)\.origin/);
    assert.match(readTemplate("config/env.client.ts"), /NEXT_PUBLIC_APP_URL/);
  });

  test("SEO code never derives URLs from request headers", () => {
    const seoFiles = [
      ...sourcesIn(path.join(templateSrc, "lib/seo")),
      path.join(templateSrc, "i18n/seo.server.ts"),
      path.join(templateSrc, "app/robots.ts"),
      path.join(templateSrc, "app/sitemap.ts"),
      path.join(templateSrc, "app/[locale]/layout.tsx"),
      path.join(templateSrc, "app/[locale]/page.tsx"),
    ];
    for (const file of seoFiles) {
      assert.doesNotMatch(
        read(file),
        /\bheaders\(\)|x-forwarded-host|["']host["']|request\.url|nextUrl/i,
        rel(file),
      );
    }
  });

  test("metadataBase is set only from the trusted site URL", () => {
    const layout = readTemplate("app/[locale]/layout.tsx");
    assert.match(layout, /metadataBase: new URL\(siteConfig\.url\)/);
    assert.match(layout, /siteConfig\.url === undefined/);
  });
});

describe("structured data", () => {
  test("dangerouslySetInnerHTML is used only by the escaping JsonLd component", () => {
    const users = allSources.filter((file) => /dangerouslySetInnerHTML/.test(read(file)));
    assert.deepEqual(users.map(rel), [
      rel(path.join(templateSrc, "components/shared/json-ld.tsx")),
    ]);
    const component = read(users[0]);
    assert.match(component, /__html: serializeJsonLd\(data\)/);
    assert.match(component, /type="application\/ld\+json"/);
  });

  test("no organization details or social accounts are invented", () => {
    const site = readTemplate("config/site.ts");
    assert.match(site, /organization: undefined/);
    const page = readTemplate("app/[locale]/page.tsx");
    assert.match(
      page,
      /organization \? <JsonLd data=\{buildOrganizationJsonLd\(organization\)\} \/> : null/,
    );
    for (const file of templateSources) {
      const source = read(file);
      assert.doesNotMatch(source, /twitter: \{[^}]*\b(site|creator)\s*:/, rel(file));
      assert.doesNotMatch(
        source,
        /(twitter|x|facebook|linkedin|instagram|github)\.com\/[A-Za-z0-9_]+/i,
        `${rel(file)} names a social account`,
      );
      assert.doesNotMatch(source, /aggregateRating|"Review"|ratingValue/, rel(file));
    }
  });
});

describe("indexing policy wiring", () => {
  test("the root layout, robots.txt, the sitemap, and the Proxy read the same policy", () => {
    assert.match(
      readTemplate("app/[locale]/layout.tsx"),
      /robots: robotsMetadata\(getIndexingPolicy\(\)\)/,
    );
    const robots = readTemplate("app/robots.ts");
    assert.match(robots, /if \(!policy\.indexable \|\| siteConfig\.url === undefined\)/);
    assert.match(robots, /sitemap: absoluteUrl\(siteConfig\.url, "\/sitemap\.xml"\)/);
    assert.match(readTemplate("app/sitemap.ts"), /buildLocalizedSitemap\(routes\)/);
    const proxy = readTemplate("proxy.ts");
    assert.match(
      proxy,
      /getIndexingPolicy\(\)\.indexable \? \{\} : \{ "X-Robots-Tag": NOINDEX_HEADER_VALUE \}/,
    );
    const server = readTemplate("lib/seo/indexing.server.ts");
    assert.match(server, /^import "server-only";/m);
    assert.match(server, /nodeEnv: serverEnv\.NODE_ENV/);
    assert.match(server, /deploymentEnv: serverEnv\.DEPLOYMENT_ENV/);
    assert.match(server, /siteIndexing: serverEnv\.SITE_INDEXING/);
  });

  test("the environment defaults to noindex and documents the decision", () => {
    const env = read(path.join(templateRoot, ".env.example"));
    assert.match(env, /^DEPLOYMENT_ENV=$/m);
    assert.match(env, /^SITE_INDEXING=$/m);
    const schema = readTemplate("config/env.server.ts");
    assert.match(
      schema,
      /DEPLOYMENT_ENV: z\.enum\(\["development", "preview", "staging", "production"\]\)\.optional\(\)/,
    );
    assert.match(schema, /SITE_INDEXING: z\.enum\(\["index", "noindex"\]\)\.optional\(\)/);
  });

  test("the sitemap lists explicit public routes only", () => {
    const sitemap = readTemplate("app/sitemap.ts");
    assert.match(sitemap, /const routes: readonly SitemapRoute\[\] = \[\{ path: "\/" \}\];/);
    assert.doesNotMatch(sitemap, /showcase|design-system|readdir|glob/);
  });
});

describe("Open Graph image", () => {
  test("it uses the built-in font, fetches nothing, and has a fixed size", () => {
    const image = readTemplate("app/[locale]/opengraph-image.tsx");
    assert.match(image, /from "next\/og"/);
    assert.match(image, /export const size = siteConfig\.ogImage/);
    assert.match(image, /export const contentType = "image\/png"/);
    assert.match(image, /export function generateStaticParams\(\)/, "prerendered per locale");
    assert.doesNotMatch(image, /\bfetch\(|readFile|fonts:|googleapis|https?:\/\//);
  });
});

describe("playground", { skip: !hasOverlay }, () => {
  test("every playground route is noindex", () => {
    assert.match(
      read(path.join(overlayRoot, "src/app/[locale]/showcase/layout.tsx")),
      /export const metadata: Metadata = \{ robots: \{ index: false, follow: false \} \}/,
    );
    assert.match(
      read(path.join(overlayRoot, "src/app/[locale]/design-system/page.tsx")),
      /robots: \{ index: false, follow: false \}/,
    );
    const appRoot = path.join(overlayRoot, "src/app/[locale]");
    assert.deepEqual(readdirSync(appRoot).sort(), ["design-system", "showcase"]);
  });

  test("playground pages that build their own metadata stay noindex", () => {
    for (const file of overlaySources) {
      for (const match of read(file).matchAll(/return buildLocalizedMetadata\(\{[^}]*\}/g)) {
        assert.match(match[0], /noindex: true/, rel(file));
      }
    }
  });
});
