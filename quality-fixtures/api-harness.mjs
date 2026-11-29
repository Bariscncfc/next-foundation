// Shared setup for the networking tests (api-*.test.mjs).
//
// The HTTP client in templates/base/src/lib/api is plain TypeScript with relative `.ts` imports, so
// Node.js runs it directly through type stripping. The modules are copied to a throw-away
// directory with a `package.json` that declares ES modules (the template's own package.json has no
// `type` field). `client.ts` and `server.ts` are not copied: they depend on the Next.js
// environment modules and are covered by lint fixtures, the type-check, and the production build.
//
// By default the tests use templates/base and the dependencies installed for apps/playground
// (`pnpm playground:materialize && pnpm install`). Set NEXT_FOUNDATION_API_TEMPLATE to a directory
// that contains `src/lib/api` and installed `node_modules` (a standalone copy of the template) to
// run the same tests against it.
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { pathToFileURL } from "node:url";

const repoRoot = path.resolve(import.meta.dirname, "..");
const override = process.env.NEXT_FOUNDATION_API_TEMPLATE;

export const templateRoot = override
  ? path.resolve(override)
  : path.join(repoRoot, "templates/base");
export const modulesRoot = override
  ? path.resolve(override)
  : path.join(repoRoot, "apps/playground");
export const apiSourceDir = path.join(templateRoot, "src/lib/api");

const NOT_LOADED = new Set(["client.ts", "server.ts"]);
const prefix = "next-foundation-api-";

/** Creates a temporary directory that is removed when the current test file finishes. */
export function makeTempDir() {
  const root = realpathSync(os.tmpdir());
  const dir = realpathSync(mkdtempSync(path.join(root, prefix)));
  after(() => {
    if (path.dirname(dir) === root && path.basename(dir).startsWith(prefix)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  return dir;
}

/** Loads the HTTP client modules and Zod. */
export async function loadApi() {
  assert.ok(
    existsSync(path.join(modulesRoot, "node_modules", "zod")),
    "Template dependencies are not installed. Run `pnpm playground:materialize && pnpm install` first.",
  );

  const dir = makeTempDir();
  const target = path.join(dir, "api");
  mkdirSync(target);
  writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }\n');
  for (const name of readdirSync(apiSourceDir)) {
    if (name.endsWith(".ts") && !NOT_LOADED.has(name)) {
      copyFileSync(path.join(apiSourceDir, name), path.join(target, name));
    }
  }
  const load = (name) => import(pathToFileURL(path.join(target, `${name}.ts`)).href);

  const require = createRequire(path.join(modulesRoot, "package.json"));
  const zodModule = await import(pathToFileURL(require.resolve("zod")).href);
  const z = zodModule.z ?? zodModule.default?.z ?? zodModule.default;

  return {
    z,
    http: await load("http-client"),
    errors: await load("errors"),
    url: await load("url"),
    retry: await load("retry"),
    timeout: await load("timeout"),
    response: await load("response"),
  };
}

/**
 * A fake `fetch`. `handler({ url, init, headers, call })` returns a `Response` (or a promise).
 * Every call is recorded in `fake.calls`; `fake.aborted` lists calls whose signal aborted.
 */
export function createFakeFetch(handler) {
  const calls = [];
  const fake = async (url, init = {}) => {
    const record = {
      url,
      init,
      headers: new Headers(init.headers),
      call: calls.length + 1,
      aborted: false,
    };
    init.signal?.addEventListener("abort", () => (record.aborted = true), { once: true });
    calls.push(record);
    return handler(record);
  };
  fake.calls = calls;
  return fake;
}

/** A fetch that never answers until its signal aborts, then rejects like the real one. */
export function hangingFetch() {
  return createFakeFetch(
    ({ init }) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener(
          "abort",
          () => reject(init.signal.reason ?? new DOMException("Aborted", "AbortError")),
          { once: true },
        );
      }),
  );
}

export const json = (body, init) => Response.json(body, init);

export const problem = (body, status = 400) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/problem+json" },
  });

/** Rejects unless `promise` rejects with an ApiError of the given kind; returns the error. */
export async function rejectsWithKind(errors, promise, kind) {
  let caught;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  assert.ok(caught, `Expected an ApiError of kind "${kind}", but the promise resolved.`);
  assert.ok(errors.isApiError(caught), `Expected an ApiError, got ${String(caught)}`);
  assert.equal(
    caught.kind,
    kind,
    `Expected kind "${kind}", got "${caught.kind}": ${caught.message}`,
  );
  return caught;
}
