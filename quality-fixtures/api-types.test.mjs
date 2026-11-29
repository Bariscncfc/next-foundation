// Compile-time contract of the HTTP client. The public types must not promise more than the
// runtime guarantees: a schema infers its output type, a parse mode selects its result type, and a
// bare call returns `unknown` (not `any`). Invalid combinations must fail to compile.
//
// The fixture is type-checked with the template's TypeScript against a copy of src/lib/api.
// `// @ts-expect-error` lines must fail to compile: an unused directive is itself an error.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";

import { apiSourceDir, makeTempDir, modulesRoot } from "./api-harness.mjs";

// The TypeScript version the template itself is built with (works for a standalone copy too).
const ts = createRequire(path.join(modulesRoot, "package.json"))("typescript");

const fixture = `
import { z } from "zod";

import { createHttpClient } from "./api/http-client.ts";
import type { ApiResponse } from "./api/types.ts";

type Both<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type IsAny<T> = 0 extends 1 & T ? true : false;
declare function expectType<T extends true>(): T;

const api = createHttpClient({ baseUrl: "https://api.example.com" });
const userSchema = z.object({ id: z.number(), name: z.string() });

export async function contract() {
  // A schema infers the output type, including transformations.
  const user = await api.get("/users/1", { schema: userSchema });
  expectType<Both<typeof user, { id: number; name: string }>>();
  const count = await api.get("/count", { schema: z.string().transform(Number) });
  expectType<Both<typeof count, number>>();
  const created = await api.post("/users", { json: { name: "Ada" }, schema: userSchema });
  expectType<Both<typeof created, { id: number; name: string }>>();

  // Without a schema or generic the result is unknown, never any.
  const bare = await api.get("/anything");
  expectType<Both<typeof bare, unknown>>();
  expectType<Both<IsAny<typeof bare>, false>>();

  // A declared generic is the caller's compile-time claim.
  const declared = await api.get<{ a: number }>("/a");
  expectType<Both<typeof declared, { a: number }>>();

  // Parse modes select their result type.
  const text = await api.get("/t", { parse: "text" });
  expectType<Both<typeof text, string>>();
  const blob = await api.get("/b", { parse: "blob" });
  expectType<Both<typeof blob, Blob>>();
  const buffer = await api.get("/b", { parse: "arrayBuffer" });
  expectType<Both<typeof buffer, ArrayBuffer>>();
  const raw = await api.get("/r", { parse: "raw" });
  expectType<Both<typeof raw, Response>>();
  const none = await api.delete("/n", { parse: "none" });
  expectType<Both<typeof none, void>>();

  // Metadata variant.
  const meta = await api.requestWithMeta("/m", { schema: userSchema, method: "POST" });
  expectType<Both<typeof meta, ApiResponse<{ id: number; name: string }>>>();
  expectType<Both<typeof meta.status, number>>();

  // Valid usage compiles.
  await api.put("/u", { json: { a: 1 }, headers: { "x-a": "1" }, timeout: 1000, retry: { maxRetries: 1 } });
  await api.get("/u", {
    query: { tag: ["a", "b"], page: 1, active: true, none: null, missing: undefined },
    next: { revalidate: 60, tags: ["users"] },
    cache: "force-cache",
    signal: new AbortController().signal,
  });

  // @ts-expect-error GET requests cannot have a JSON body
  await api.get("/u", { json: {} });
  // @ts-expect-error GET requests cannot have a raw body
  await api.get("/u", { body: "x" });
  // @ts-expect-error HEAD requests cannot have a body
  await api.head("/u", { json: {} });
  // @ts-expect-error a schema only applies to JSON responses
  await api.get("/u", { schema: userSchema, parse: "text" });
  // @ts-expect-error unsupported parse mode
  await api.get("/u", { parse: "xml" });
  // @ts-expect-error unsupported method
  await api.request("/u", { method: "TRACE" });
  // @ts-expect-error request streams are not supported
  await api.post("/u", { body: new ReadableStream() });
  // @ts-expect-error query values are primitives or arrays of primitives
  await api.get("/u", { query: { when: new Date() } });
  // @ts-expect-error the base URL is required
  createHttpClient({});
  // @ts-expect-error the client is immutable
  api.get = api.post;
}
`;

test("the public types infer schema outputs and reject invalid combinations", () => {
  const dir = makeTempDir();
  const apiCopy = path.join(dir, "api");
  mkdirSync(apiCopy);
  for (const name of readdirSync(apiSourceDir)) {
    if (name.endsWith(".ts") && name !== "client.ts" && name !== "server.ts") {
      copyFileSync(path.join(apiSourceDir, name), path.join(apiCopy, name));
    }
  }
  symlinkSync(path.join(modulesRoot, "node_modules"), path.join(dir, "node_modules"), "dir");
  const file = path.join(dir, "contract.ts");
  writeFileSync(file, fixture);

  const program = ts.createProgram([file], {
    strict: true,
    noEmit: true,
    noUncheckedIndexedAccess: true,
    erasableSyntaxOnly: true,
    allowImportingTsExtensions: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    lib: ["lib.dom.d.ts", "lib.esnext.d.ts"],
    types: [],
    skipLibCheck: true,
  });
  const diagnostics = ts
    .getPreEmitDiagnostics(program)
    .filter(
      (diagnostic) => diagnostic.file === undefined || diagnostic.file.fileName.startsWith(dir),
    )
    .map((diagnostic) => {
      const position = diagnostic.file?.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      return `${path.relative(dir, diagnostic.file?.fileName ?? "")}:${(position?.line ?? 0) + 1} TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;
    });
  assert.deepEqual(diagnostics, [], `Type contract violated:\n${diagnostics.join("\n")}`);
});
