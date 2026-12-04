// Structural guarantees of the networking layer that must hold without running the app:
//   - the HTTP core is environment-neutral (relative imports and a type-only Zod import);
//   - the browser entry point imports no server-only module, and the server entry point is guarded;
//   - no barrel file can expose server-only code to client bundles;
//   - public and private environment variables stay separate;
//   - demonstration routes exist only in the playground overlay.
// ESLint fixtures (cases/template) cover the import rules; the production build covers bundling.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { apiSourceDir, templateRoot } from "./api-harness.mjs";

const read = (...segments) => readFileSync(path.join(templateRoot, ...segments), "utf8");

/** Import and re-export specifiers with their `type` marker. */
function importsOf(source) {
  const pattern = /^(?:import|export)\s+(type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/gm;
  return [...source.matchAll(pattern)].map(([, type, specifier]) => ({
    type: Boolean(type),
    specifier,
  }));
}

const sourceFiles = readdirSync(apiSourceDir).filter(
  (name) => name.endsWith(".ts") && !/\.(test|spec)\.ts$/.test(name),
);
// The two composition slots are entry-point adapters, not part of the environment-neutral core.
const adapters = new Set(["client.ts", "server.ts", "hooks.client.ts", "hooks.server.ts"]);
const coreFiles = sourceFiles.filter((name) => !adapters.has(name));

describe("HTTP core", () => {
  test("only relative modules and a type-only zod import are used (no React, Next.js, state, or auth)", () => {
    assert.ok(coreFiles.length > 0);
    for (const file of coreFiles) {
      for (const { type, specifier } of importsOf(read("src/lib/api", file))) {
        if (specifier === "zod") {
          assert.equal(type, true, `${file}: zod may only be imported as a type in the core`);
        } else {
          assert.match(specifier, /^\.\/[\w-]+\.ts$/, `${file}: unexpected import "${specifier}"`);
        }
      }
    }
  });

  test("the core does not import the entry points", () => {
    for (const file of coreFiles) {
      for (const { specifier } of importsOf(read("src/lib/api", file))) {
        assert.ok(!/\/(client|server)\.ts$/.test(specifier), `${file} imports an entry point`);
      }
    }
  });

  test("there is no barrel file that could re-export the server entry point", () => {
    assert.ok(!existsSync(path.join(apiSourceDir, "index.ts")));
    assert.ok(!existsSync(path.join(apiSourceDir, "index.tsx")));
    for (const file of sourceFiles) {
      const source = read("src/lib/api", file);
      assert.ok(
        !/^export\s+(?:\*|\{[^}]*\})\s+from\s/m.test(source),
        `${file} re-exports another module`,
      );
    }
  });
});

describe("entry points", () => {
  test("server.ts starts with the server-only guard", () => {
    const source = read("src/lib/api/server.ts");
    assert.match(source, /^import "server-only";/);
    assert.ok(importsOf(source).some(({ specifier }) => specifier === "@/config/env.server"));
  });

  test("client.ts imports no server-only module", () => {
    const imports = importsOf(read("src/lib/api/client.ts")).map(({ specifier }) => specifier);
    assert.deepEqual(
      imports.sort(),
      ["./errors.ts", "./hooks.client.ts", "./http-client.ts", "@/config/env.client"].sort(),
    );
    const hookImports = importsOf(read("src/lib/api/hooks.client.ts")).map(
      ({ specifier }) => specifier,
    );
    for (const specifier of [...imports, ...hookImports]) {
      assert.ok(!/server/.test(specifier), `client.ts imports ${specifier}`);
    }
    assert.ok(
      !/\bserver-only\b/.test(read("src/lib/api/client.ts").replace(/\/\*[\s\S]*?\*\//g, "")),
    );
  });

  test("neither entry point forwards incoming cookies or headers automatically", () => {
    for (const file of ["client.ts", "server.ts"]) {
      const source = read("src/lib/api", file);
      assert.ok(
        !/next\/headers|\bcookies\(|\bheaders\(/.test(source),
        `${file} reads request headers`,
      );
    }
  });
});

describe("environment contract", () => {
  test("the private backend URL is server-only and the public one is NEXT_PUBLIC_-prefixed", () => {
    const server = read("src/config/env.server.ts");
    const client = read("src/config/env.client.ts");
    assert.match(server, /process\.env\.API_BASE_URL/);
    assert.ok(!/NEXT_PUBLIC_/.test(server));
    assert.match(client, /process\.env\.NEXT_PUBLIC_API_BASE_URL/);
    assert.ok(
      !/(?<!NEXT_PUBLIC_)\bAPI_BASE_URL\b/.test(client),
      "env.client.ts names the private variable",
    );
  });

  test(".env.example documents both variables without values", () => {
    const example = read(".env.example");
    assert.match(example, /^API_BASE_URL=$/m);
    assert.match(example, /^NEXT_PUBLIC_API_BASE_URL=$/m);
    assert.ok(
      !/https?:\/\/(?!example\.com|api\.example\.com)/.test(example),
      "no real URLs in .env.example",
    );
  });

  test("the API configuration is optional", () => {
    assert.match(read("src/config/env.server.ts"), /API_BASE_URL: z[\s\S]*?\.optional\(\)/);
    assert.match(
      read("src/config/env.client.ts"),
      /NEXT_PUBLIC_API_BASE_URL: z[\s\S]*?\.optional\(\)/,
    );
  });
});

describe("demonstration routes", () => {
  test("the canonical template has only the health API route and no playground demos", () => {
    assert.ok(existsSync(path.join(templateRoot, "src/app/api/health/route.ts")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/api/playground")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/api/monitoring")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/showcase")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/[locale]/showcase")));
  });
});
