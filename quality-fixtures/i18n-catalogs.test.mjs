// Message catalog guarantees (P10) that must hold before anything renders:
//   - every locale has the same namespaces and exactly the same keys as English (the default
//     locale, which types every `t()` call);
//   - every message is a non-empty string with valid ICU syntax, and each translation uses the same
//     arguments (placeholders, plurals, selects, rich-text tags) as English;
//   - the namespace registry in `src/i18n/messages.ts` matches the files on disk, and the root
//     client payload stays small;
//   - playground-only messages follow the same rules.
// Missing keys therefore fail CI here instead of surfacing as raw keys in production.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, modulesRoot, overlayRoot, templateRoot } from "./state-harness.mjs";

// The ICU parser next-intl uses, resolved through its own dependency chain (no extra dependency).
const nextIntlManifest = realpathSync(
  path.join(modulesRoot, "node_modules/next-intl/package.json"),
);
const useIntlEntry = createRequire(nextIntlManifest).resolve("use-intl");
const messageFormatEntry = createRequire(useIntlEntry).resolve("intl-messageformat");
const { parse, TYPE } = createRequire(messageFormatEntry)("@formatjs/icu-messageformat-parser");

const messagesRoot = path.join(templateRoot, "messages");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const localesSource = readFileSync(path.join(templateRoot, "src/i18n/config.ts"), "utf8");
const locales = JSON.parse(/export const locales = (\[[^\]]*\])/.exec(localesSource)?.[1] ?? "[]");
const defaultLocale = /export const defaultLocale: Locale = "([^"]+)"/.exec(localesSource)?.[1];

/** Flattens a catalog into `["a.b.c", value]` pairs. */
function leaves(value, prefix = "") {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [[prefix, value]];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix === "" ? key : `${prefix}.${key}`),
  );
}

/** Argument names and kinds a message uses, for example `count:plural`, `name:argument`, `b:tag`. */
function argumentsOf(elements, found = new Set()) {
  for (const element of elements) {
    switch (element.type) {
      case TYPE.argument:
        found.add(`${element.value}:argument`);
        break;
      case TYPE.number:
      case TYPE.date:
      case TYPE.time:
        found.add(`${element.value}:${TYPE[element.type]}`);
        break;
      case TYPE.plural:
      case TYPE.select:
        found.add(`${element.value}:${TYPE[element.type]}`);
        for (const option of Object.values(element.options)) argumentsOf(option.value, found);
        break;
      case TYPE.tag:
        found.add(`${element.value}:tag`);
        argumentsOf(element.children, found);
        break;
      default:
        break;
    }
  }
  return found;
}

function assertValidMessage(id, message) {
  assert.equal(typeof message, "string", `${id} is not a string`);
  assert.notEqual(message.trim(), "", `${id} is empty`);
  try {
    return parse(message);
  } catch (error) {
    assert.fail(`${id} has invalid ICU syntax: ${error instanceof Error ? error.message : error}`);
  }
}

/** Checks one set of catalogs (`{ locale: catalog }`) against the default locale. */
function assertCatalogParity(label, catalogs) {
  const reference = new Map(leaves(catalogs[defaultLocale]));
  assert.ok(reference.size > 0, `${label}: the ${defaultLocale} catalog is empty`);
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const entries = new Map(leaves(catalog));
    const missing = [...reference.keys()].filter((key) => !entries.has(key));
    const extra = [...entries.keys()].filter((key) => !reference.has(key));
    assert.deepEqual(missing, [], `${label}: keys missing in ${locale}`);
    assert.deepEqual(extra, [], `${label}: keys only in ${locale}`);
    for (const [key, message] of entries) {
      const id = `${label} ${locale}:${key}`;
      for (const segment of key.split(".")) {
        assert.ok(/^[A-Za-z0-9_-]+$/.test(segment), `${id}: key segments use [A-Za-z0-9_-] only`);
      }
      const ast = assertValidMessage(id, message);
      const expected = argumentsOf(assertValidMessage(id, reference.get(key)));
      assert.deepEqual([...argumentsOf(ast)].sort(), [...expected].sort(), `${id}: arguments`);
    }
  }
}

describe("locale configuration", () => {
  test("en and tr are supported, and English is the default", () => {
    assert.deepEqual(locales, ["en", "tr"]);
    assert.equal(defaultLocale, "en");
  });
});

describe("template catalogs", () => {
  const namespaceFiles = (locale) =>
    readdirSync(path.join(messagesRoot, locale))
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.slice(0, -".json".length))
      .sort();

  test("every locale has a catalog directory with the same namespaces", () => {
    assert.deepEqual(readdirSync(messagesRoot).sort(), [...locales].sort());
    const reference = namespaceFiles(defaultLocale);
    for (const locale of locales) assert.deepEqual(namespaceFiles(locale), reference, locale);
  });

  test("the namespace registry matches the catalog files", () => {
    const source = readFileSync(path.join(templateRoot, "src/i18n/messages.ts"), "utf8");
    const registered = [
      ...(/export const namespaces = \[([^\]]*)\]/.exec(source)?.[1] ?? "").matchAll(/"([^"]+)"/g),
    ].map((match) => match[1]);
    assert.deepEqual([...registered].sort(), namespaceFiles(defaultLocale));
    for (const namespace of registered) {
      assert.match(
        source,
        new RegExp(`readonly "?${namespace}"?: typeof `),
        `Messages.${namespace}`,
      );
    }
  });

  test("the root client payload is limited to small, shared namespaces", () => {
    const source = readFileSync(path.join(templateRoot, "src/i18n/messages.ts"), "utf8");
    const root = /export const rootClientNamespaces = \[([^\]]*)\]/.exec(source)?.[1] ?? "";
    assert.deepEqual(
      [...root.matchAll(/"([^"]+)"/g)].map((match) => match[1]),
      ["common", "errors"],
    );
  });

  test("every locale has exactly the keys and arguments of English, with valid ICU messages", () => {
    for (const namespace of namespaceFiles(defaultLocale)) {
      const catalogs = Object.fromEntries(
        locales.map((locale) => [
          locale,
          readJson(path.join(messagesRoot, locale, `${namespace}.json`)),
        ]),
      );
      assertCatalogParity(namespace, catalogs);
    }
  });

  test("translations are real translations, not copies of English", () => {
    for (const locale of locales.filter((locale) => locale !== defaultLocale)) {
      let total = 0;
      let identical = 0;
      for (const namespace of namespaceFiles(defaultLocale)) {
        const english = new Map(
          leaves(readJson(path.join(messagesRoot, defaultLocale, `${namespace}.json`))),
        );
        for (const [key, message] of leaves(
          readJson(path.join(messagesRoot, locale, `${namespace}.json`)),
        )) {
          total += 1;
          if (message === english.get(key)) identical += 1;
        }
      }
      assert.ok(
        identical / total < 0.15,
        `${locale}: ${identical} of ${total} messages are English`,
      );
    }
  });

  test("plural messages cover the `other` category", () => {
    const check = (elements, id) => {
      for (const element of elements) {
        if (element.type === TYPE.plural || element.type === TYPE.select) {
          assert.ok("other" in element.options, `${id}: ${element.value} has no "other" case`);
          for (const option of Object.values(element.options)) check(option.value, id);
        }
        if (element.type === TYPE.tag) check(element.children, id);
      }
    };
    for (const locale of locales) {
      for (const file of readdirSync(path.join(messagesRoot, locale))) {
        for (const [key, message] of leaves(readJson(path.join(messagesRoot, locale, file)))) {
          check(parse(message), `${locale}/${file}:${key}`);
        }
      }
    }
  });
});

describe("playground catalogs", { skip: !hasOverlay }, () => {
  test("route-local message files have the same keys and arguments in every locale", () => {
    const appRoot = path.join(overlayRoot, "src/app");
    const directories = readdirSync(appRoot, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name === "_messages")
      .map((entry) => path.join(entry.parentPath, entry.name));
    assert.ok(directories.length > 0, "the i18n showcase has route-local messages");
    for (const directory of directories) {
      const catalogs = Object.fromEntries(
        locales.map((locale) => {
          const file = path.join(directory, `${locale}.json`);
          assert.ok(existsSync(file), `${path.relative(overlayRoot, file)} exists`);
          return [locale, readJson(file)];
        }),
      );
      assertCatalogParity(path.relative(overlayRoot, directory), catalogs);
    }
  });
});
