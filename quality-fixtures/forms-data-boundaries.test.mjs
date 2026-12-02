// Structural guarantees of the forms and data table layers (P9):
//   - the approved libraries are installed, at the approved majors, and no competing framework is;
//   - React Hook Form is used directly (no custom `useForm`), and interactive components are leaves;
//   - one `useReactTable` call, with its lint exception justified;
//   - previews revoke object URLs, uploads report no invented progress, and multipart requests set
//     no Content-Type by hand;
//   - nothing patches the Next.js router or the History API;
//   - the playground feature authorizes every fixture request on the server and never ships in the
//     template.
// ESLint fixtures (cases/template) cover the import boundaries; behavior is in forms-behavior and
// data-table-behavior.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, overlayRoot, templateRoot } from "./state-harness.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(file, "utf8");

function sourcesIn(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

const templateSrc = path.join(templateRoot, "src");
const templateSources = sourcesIn(templateSrc);
const overlaySources = hasOverlay ? sourcesIn(path.join(overlayRoot, "src")) : [];
const rel = (file) => path.relative(repoRoot, file);
const pkg = JSON.parse(read(path.join(templateRoot, "package.json")));
const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };

describe("dependencies", () => {
  test("the approved form, table, and calendar libraries are runtime dependencies", () => {
    for (const name of [
      "react-hook-form",
      "@hookform/resolvers",
      "zod",
      "@tanstack/react-table",
      "react-day-picker",
      "date-fns",
    ]) {
      assert.ok(pkg.dependencies[name], `${name} is a dependency`);
    }
  });

  test("TanStack Table stays on v8 and React Hook Form on v7", () => {
    assert.match(pkg.dependencies["@tanstack/react-table"], /^\^?8\./);
    assert.match(pkg.dependencies["react-hook-form"], /^\^?7\./);
  });

  test("no competing form, table, or grid framework is installed", () => {
    const competing =
      /^(formik|yup|final-form|react-final-form|@tanstack\/react-form|react-table|ag-grid-.*|@ag-grid-.*|@syncfusion\/.*|devextreme.*|@devexpress\/.*|@mui\/x-data-grid.*|material-react-table|mantine-react-table|react-data-grid|handsontable|@handsontable\/.*)$/;
    assert.deepEqual(
      Object.keys(dependencies).filter((name) => competing.test(name)),
      [],
    );
  });
});

describe("form and table components", () => {
  const formsDir = path.join(templateSrc, "components/shared/forms");
  const tableDir = path.join(templateSrc, "components/shared/data-table");

  test("React Hook Form is used directly: no custom useForm wrapper", () => {
    for (const file of [...templateSources, ...overlaySources]) {
      assert.doesNotMatch(
        read(file),
        /export\s+(?:function|const)\s+useForm\b/,
        `${rel(file)} defines its own useForm`,
      );
    }
  });

  test("components that use hooks are Client Components; pure helpers are not", () => {
    for (const file of [...sourcesIn(formsDir), ...sourcesIn(tableDir)]) {
      const source = read(file);
      if (!/\buse[A-Z]\w*\(/.test(source)) continue;
      assert.match(source, /^["']use client["']/, rel(file));
    }
    for (const dir of ["lib/forms", "lib/data-table", "utils"]) {
      for (const file of sourcesIn(path.join(templateSrc, dir))) {
        const source = read(file);
        assert.doesNotMatch(source, /^["']use client["']/m, rel(file));
        assert.doesNotMatch(source, /from ["']react["']/, `${rel(file)} imports React`);
      }
    }
  });

  test("there is no barrel file inside the shared component directories", () => {
    for (const dir of [
      formsDir,
      tableDir,
      path.join(templateSrc, "lib/forms"),
      path.join(templateSrc, "lib/data-table"),
    ]) {
      assert.ok(!existsSync(path.join(dir, "index.ts")), `${rel(dir)}/index.ts`);
      assert.ok(!existsSync(path.join(dir, "index.tsx")), `${rel(dir)}/index.tsx`);
    }
  });

  test("useReactTable is called once, behind a justified lint exception", () => {
    const callers = templateSources.filter((file) => /\buseReactTable\(/.test(read(file)));
    assert.deepEqual(callers.map(rel), [rel(path.join(tableDir, "use-data-table.ts"))]);
    const source = read(callers[0]);
    assert.equal(source.match(/\buseReactTable\(/g).length, 1);
    assert.match(source, /^["']use no memo["'];/m);
    assert.match(
      source,
      /eslint-disable-next-line react-hooks\/incompatible-library -- \S.+\n\s+return useReactTable\(/,
    );
    for (const file of [...templateSources, ...overlaySources]) {
      if (file === callers[0]) continue;
      assert.doesNotMatch(read(file), /incompatible-library/, `${rel(file)} disables the rule`);
    }
  });

  test("file previews revoke their object URLs, and uploads invent no progress", () => {
    const upload = read(path.join(formsDir, "form-file-upload.tsx"));
    assert.match(upload, /URL\.createObjectURL\(/);
    assert.match(upload, /URL\.revokeObjectURL\(/);
    assert.doesNotMatch(upload, /setInterval|setTimeout|<Progress\b|aria-valuenow/);
    assert.match(read(path.join(templateSrc, "lib/forms/files.ts")), /NOT a security boundary/);
  });

  test("multipart requests never set Content-Type by hand", () => {
    for (const file of [...templateSources, ...overlaySources]) {
      const source = read(file);
      if (!/FormData|appendFiles/.test(source)) continue;
      assert.doesNotMatch(source, /["']content-type["']\s*:/i, `${rel(file)} sets Content-Type`);
    }
  });

  test("nothing patches the router or the History API", () => {
    const patching =
      /\bhistory\.(?:pushState|replaceState|back|go)\s*=|\brouter\.(?:push|replace|back)\s*=|Router\.prototype/;
    for (const file of [...templateSources, ...overlaySources]) {
      assert.doesNotMatch(read(file), patching, rel(file));
    }
  });

  test("the beforeunload listener is registered only through the guard", () => {
    const registering = [...templateSources, ...overlaySources].filter((file) =>
      /addEventListener\(\s*["']beforeunload["']/.test(read(file)),
    );
    assert.deepEqual(registering.map(rel), [
      rel(path.join(templateSrc, "lib/forms/submission.ts")),
    ]);
    assert.match(
      read(path.join(templateSrc, "hooks/use-unsaved-changes.ts")),
      /createBeforeUnloadGuard\(window\)/,
    );
  });
});

describe("the template ships no example feature", () => {
  test("no features, showcase route, or fixture endpoints in the template", () => {
    for (const relative of [
      "src/features",
      "src/app/showcase",
      "src/app/[locale]/showcase",
      "src/app/api/playground",
    ]) {
      assert.ok(!existsSync(path.join(templateRoot, relative)), relative);
    }
    for (const file of templateSources) {
      assert.doesNotMatch(
        read(file),
        /features\/projects|api\/playground\/projects|data-management/,
        rel(file),
      );
    }
  });

  test("the standalone validation checks that the showcase is absent", () => {
    const script = read(path.join(repoRoot, "scripts/validate-standalone-template.mjs"));
    assert.match(script, /"\/showcase\/data-management"/);
    assert.match(script, /"\/api\/playground\/projects"/);
  });
});

describe("example feature (playground)", { skip: !hasOverlay }, () => {
  const feature = path.join(overlayRoot, "src/features/projects");
  const routes = path.join(overlayRoot, "src/app/api/playground/projects");

  test("every fixture Route Handler authorizes on the server", () => {
    const handlers = sourcesIn(routes).filter((file) => path.basename(file) === "route.ts");
    assert.ok(handlers.length >= 5);
    for (const file of handlers) {
      const source = read(file);
      const exported = [
        ...source.matchAll(/export (?:async )?function (GET|POST|PATCH|PUT|DELETE)\b/g),
      ];
      assert.ok(exported.length > 0, rel(file));
      assert.equal(
        source.match(/withProjectsAccess\(/g)?.length ?? 0,
        exported.length,
        `${rel(file)}: each handler calls withProjectsAccess`,
      );
    }
    assert.match(
      read(path.join(routes, "[id]/route.ts")),
      /withProjectsAccess\(request, "projects:delete"/,
    );
  });

  test("backend sort and filter fields are allowlisted on the server too", () => {
    const http = read(path.join(routes, "_http.ts"));
    assert.match(http, /SORT_FIELDS/);
    assert.match(http, /STATUSES/);
  });

  test("the feature talks to the network only through its API module and mutations never retry", () => {
    for (const file of sourcesIn(feature)) {
      const source = read(file);
      assert.doesNotMatch(source, /\bfetch\(/, `${rel(file)} calls fetch directly`);
      assert.doesNotMatch(source, /from ["']zustand/, `${rel(file)} uses Zustand`);
      assert.doesNotMatch(
        source,
        /from ["']@\/features\/(?!projects)/,
        `${rel(file)} imports another feature`,
      );
    }
    const mutations = read(path.join(feature, "api/projects.mutations.ts"));
    assert.doesNotMatch(mutations, /\bretry\s*:/);
    assert.doesNotMatch(mutations, /toast[.(]|from ["']sonner/);
    assert.doesNotMatch(mutations, /projectKeys\.all\(/);
  });

  test("the page is a Server Component that requires a session", () => {
    const page = read(path.join(overlayRoot, "src/app/[locale]/showcase/data-management/page.tsx"));
    assert.doesNotMatch(page, /^["']use client["']/m);
    assert.match(page, /requireSession\(/);
  });
});
