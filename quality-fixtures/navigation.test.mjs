// Behavior of the canonical template's navigation helpers (modules/layouts/files/src/utils/navigation.ts):
// route matching, the single most specific active link, and navigation filtering.
//
// The module runs through Node.js type stripping. Runtime deps (`@/utils/pathname`) and type-only
// imports (`@/types/navigation`) are staged beside it; a resolve hook maps the `@/` alias.
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const layoutsSrc = path.join(repoRoot, "modules/layouts/files/src");
const tempDir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "next-foundation-navigation-")));
after(() => rmSync(tempDir, { recursive: true, force: true }));

mkdirSync(path.join(tempDir, "utils"), { recursive: true });
mkdirSync(path.join(tempDir, "types"), { recursive: true });
copyFileSync(
  path.join(layoutsSrc, "utils/navigation.ts"),
  path.join(tempDir, "utils/navigation.ts"),
);
copyFileSync(
  path.join(layoutsSrc, "types/navigation.ts"),
  path.join(tempDir, "types/navigation.ts"),
);
copyFileSync(
  path.join(repoRoot, "templates/base/src/utils/pathname.ts"),
  path.join(tempDir, "utils/pathname.ts"),
);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
    const base = path.join(tempDir, specifier.slice(2));
    const resolved = [base, `${base}.ts`, path.join(base, "index.ts")].find((candidate) =>
      existsSync(candidate),
    );
    if (resolved === undefined) return nextResolve(specifier, context);
    return { url: pathToFileURL(resolved).href, shortCircuit: true };
  },
});

const {
  containsActiveLink,
  filterNavGroups,
  getActiveHref,
  isExternalHref,
  isPathActive,
  normalizePathname,
} = await import(pathToFileURL(path.join(tempDir, "utils/navigation.ts")).href);

test("normalizePathname strips query, hash, and trailing slashes", () => {
  assert.equal(normalizePathname("/users/"), "/users");
  assert.equal(normalizePathname("/users?page=2#top"), "/users");
  assert.equal(normalizePathname("/"), "/");
  assert.equal(normalizePathname("//"), "/");
  assert.equal(normalizePathname(""), "/");
});

test("segment matching includes descendants and rejects sibling prefixes", () => {
  assert.equal(isPathActive("/users", "/users"), true);
  assert.equal(isPathActive("/users/42", "/users"), true);
  assert.equal(isPathActive("/users/42/edit", "/users"), true);
  assert.equal(isPathActive("/users/", "/users"), true);
  assert.equal(isPathActive("/users?tab=all", "/users"), true);
  assert.equal(isPathActive("/users-old", "/users"), false);
  assert.equal(isPathActive("/user", "/users"), false);
  assert.equal(isPathActive("/settings/users", "/users"), false);
});

test("exact matching ignores descendants", () => {
  assert.equal(isPathActive("/users", "/users", "exact"), true);
  assert.equal(isPathActive("/users/", "/users", "exact"), true);
  assert.equal(isPathActive("/users/42", "/users", "exact"), false);
});

test("the root only matches itself", () => {
  assert.equal(isPathActive("/", "/"), true);
  assert.equal(isPathActive("/users", "/"), false);
});

test("external hrefs never match", () => {
  assert.equal(isExternalHref("https://example.com/users"), true);
  assert.equal(isExternalHref("mailto:team@example.com"), true);
  assert.equal(isExternalHref("//cdn.example.com"), true);
  assert.equal(isExternalHref("/users"), false);
  assert.equal(isPathActive("/users", "https://example.com/users"), false);
});

const groups = [
  {
    title: "Workspace",
    items: [
      { title: "Overview", href: "/", match: "exact" },
      { title: "Users", href: "/users" },
      { title: "Archived users", href: "/users-old" },
      { title: "Reports", href: "/reports", disabled: true },
      { title: "Docs", href: "https://example.com/docs", external: true },
    ],
  },
  {
    title: "Settings",
    items: [
      {
        title: "Settings",
        href: "/settings",
        items: [
          { title: "Profile", href: "/settings/profile" },
          { title: "Billing", href: "/settings/billing" },
        ],
      },
      {
        title: "Admin",
        items: [{ title: "Audit log", href: "/admin/audit" }],
      },
    ],
  },
];

test("getActiveHref returns the most specific matching link", () => {
  assert.equal(getActiveHref(groups, "/"), "/");
  assert.equal(getActiveHref(groups, "/users/42"), "/users");
  assert.equal(getActiveHref(groups, "/users-old"), "/users-old");
  assert.equal(getActiveHref(groups, "/settings"), "/settings");
  assert.equal(getActiveHref(groups, "/settings/billing/invoices"), "/settings/billing");
  assert.equal(getActiveHref(groups, "/admin/audit"), "/admin/audit");
  assert.equal(getActiveHref(groups, "/reports"), undefined, "disabled links are never active");
  assert.equal(getActiveHref(groups, "/unknown"), undefined);
});

test("containsActiveLink marks parents of the active link", () => {
  const [settings, admin] = groups[1].items;
  assert.equal(containsActiveLink(settings, getActiveHref(groups, "/settings/billing")), true);
  assert.equal(containsActiveLink(settings, getActiveHref(groups, "/settings")), true);
  assert.equal(containsActiveLink(admin, getActiveHref(groups, "/admin/audit")), true);
  assert.equal(containsActiveLink(admin, getActiveHref(groups, "/settings")), false);
});

test("filterNavGroups removes items, emptied headings, and empty groups", () => {
  const hidden = new Set(["/settings/billing", "/admin/audit", "/", "/users", "/users-old"]);
  const filtered = filterNavGroups(
    groups,
    (item) => item.href === undefined || !hidden.has(item.href),
  );
  assert.deepEqual(
    filtered.map((group) =>
      group.items.map((item) => [item.title, item.items?.map((c) => c.title)]),
    ),
    [
      [
        ["Reports", undefined],
        ["Docs", undefined],
      ],
      [["Settings", ["Profile"]]],
    ],
  );
  assert.deepEqual(
    filterNavGroups(groups, () => false),
    [],
  );
  assert.equal(groups[1].items[0].items.length, 2, "the input is not mutated");
});
