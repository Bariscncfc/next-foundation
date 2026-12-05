import {
  normalizeHookName,
  stripSchemaSuffix,
  stripServiceSuffix,
  stripStoreSuffix,
  toCamelCase,
  toKebabCase,
  toPascalCase,
} from "../naming.js";
import type { InstalledModules, PlannedGeneratedFile, SchematicId } from "./types.js";
import { CodegenError } from "./types.js";

export type TemplateContext = {
  schematic: SchematicId;
  name: string;
  modules: InstalledModules;
  feature?: string;
  client?: boolean;
  path?: string;
};

function has(modules: InstalledModules, id: string): boolean {
  return modules.has(id);
}

function requireModule(modules: InstalledModules, id: string, forSchematic: string): void {
  if (!has(modules, id)) {
    throw new CodegenError(
      "missing-module",
      `Generating a ${forSchematic} requires the "${id}" module. Install it with: next-foundation-cli add ${id}`,
    );
  }
}

function featureDir(featureKebab: string): string {
  return `src/features/${featureKebab}`;
}

export function buildGeneratedFiles(ctx: TemplateContext): {
  files: PlannedGeneratedFile[];
  notes: string[];
} {
  switch (ctx.schematic) {
    case "feature":
      return buildFeature(ctx);
    case "component":
      return buildComponent(ctx);
    case "hook":
      return buildHook(ctx);
    case "service":
      return buildService(ctx);
    case "store":
      return buildStore(ctx);
    case "schema":
      return buildSchema(ctx);
    case "query":
      return buildQuery(ctx);
    case "page":
      return buildPage(ctx);
    default: {
      const _exhaustive: never = ctx.schematic;
      throw new CodegenError("validation", `Unknown schematic: ${String(_exhaustive)}`);
    }
  }
}

function buildFeature(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const kebab = toKebabCase(ctx.name);
  const pascal = toPascalCase(ctx.name);
  const camel = toCamelCase(ctx.name);
  const notes: string[] = [];
  const base = featureDir(kebab);
  const files: PlannedGeneratedFile[] = [];

  files.push({
    path: `${base}/types/${kebab}.ts`,
    content: `export type ${pascal}Id = string;

export type ${pascal} = {
  id: ${pascal}Id;
  name: string;
};
`,
  });

  files.push({
    path: `${base}/schemas/${kebab}.schema.ts`,
    content: `import { z } from "zod";

export const ${camel}Schema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
});
export type ${pascal} = z.output<typeof ${camel}Schema>;

export const create${pascal}InputSchema = z.object({
  name: z.string().trim().min(1).max(120),
});
export type Create${pascal}Input = z.input<typeof create${pascal}InputSchema>;
`,
  });

  files.push({
    path: `${base}/components/${kebab}-panel.tsx`,
    content: `type ${pascal}PanelProps = {
  title?: string;
};

export function ${pascal}Panel({ title = "${pascal}" }: ${pascal}PanelProps) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">
        Scaffolded by next-foundation-cli generate feature.
      </p>
    </section>
  );
}
`,
  });

  if (has(ctx.modules, "api")) {
    notes.push("Included API client helpers (api module).");
    files.push({
      path: `${base}/api/${kebab}.api.ts`,
      content: `import { z } from "zod";

import type { HttpClient } from "@/lib/api/types";

import {
  type Create${pascal}Input,
  create${pascal}InputSchema,
  ${camel}Schema,
} from "../schemas/${kebab}.schema";

export type ${pascal}RequestOptions = {
  readonly signal?: AbortSignal;
};

export function create${pascal}Api(client: HttpClient) {
  return {
    list: ({ signal }: ${pascal}RequestOptions = {}) =>
      client.get("/${kebab}", {
        schema: z.array(${camel}Schema),
        signal,
      }),
    get: (id: string, { signal }: ${pascal}RequestOptions = {}) =>
      client.get(\`/${kebab}/\${encodeURIComponent(id)}\`, {
        schema: ${camel}Schema,
        signal,
      }),
    create: (input: Create${pascal}Input, { signal }: ${pascal}RequestOptions = {}) =>
      client.post("/${kebab}", {
        json: create${pascal}InputSchema.parse(input),
        schema: ${camel}Schema,
        signal,
      }),
  };
}

export type ${pascal}Api = ReturnType<typeof create${pascal}Api>;
`,
    });
  }

  if (has(ctx.modules, "query")) {
    notes.push("Included TanStack Query keys and queryOptions (query module).");
    files.push({
      path: `${base}/api/${kebab}.keys.ts`,
      content: `export const ${camel}Keys = {
  all: ["${kebab}"] as const,
  lists: () => [...${camel}Keys.all, "list"] as const,
  list: () => [...${camel}Keys.lists()] as const,
  details: () => [...${camel}Keys.all, "detail"] as const,
  detail: (id: string) => [...${camel}Keys.details(), id] as const,
};
`,
    });
    files.push({
      path: `${base}/api/${kebab}.queries.ts`,
      content: `import { queryOptions } from "@tanstack/react-query";

import type { ${pascal}Api } from "./${kebab}.api";
import { ${camel}Keys } from "./${kebab}.keys";

export function create${pascal}Queries(api: ${pascal}Api) {
  return {
    list: () =>
      queryOptions({
        queryKey: ${camel}Keys.list(),
        queryFn: ({ signal }) => api.list({ signal }),
      }),
    detail: (id: string) =>
      queryOptions({
        queryKey: ${camel}Keys.detail(id),
        queryFn: ({ signal }) => api.get(id, { signal }),
      }),
  };
}

export type ${pascal}Queries = ReturnType<typeof create${pascal}Queries>;
`,
    });
  }

  if (has(ctx.modules, "testing")) {
    notes.push("Included colocated Vitest stub (testing module).");
    files.push({
      path: `${base}/components/${kebab}-panel.test.tsx`,
      content: `import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ${pascal}Panel } from "./${kebab}-panel";

describe("${pascal}Panel", () => {
  it("renders the title", () => {
    render(<${pascal}Panel title="Hello" />);
    expect(screen.getByRole("heading", { name: "Hello" })).toBeInTheDocument();
  });
});
`,
    });
  }

  // Export order matches simple-import-sort (path then binding name).
  const indexExports: string[] = [];
  if (has(ctx.modules, "api")) {
    indexExports.push(
      `export { create${pascal}Api, type ${pascal}Api } from "./api/${kebab}.api";`,
    );
  }
  if (has(ctx.modules, "query")) {
    indexExports.push(`export { ${camel}Keys } from "./api/${kebab}.keys";`);
    indexExports.push(
      `export { create${pascal}Queries, type ${pascal}Queries } from "./api/${kebab}.queries";`,
    );
  }
  indexExports.push(`export { ${pascal}Panel } from "./components/${kebab}-panel";`);
  indexExports.push(
    [
      "export {",
      `  type Create${pascal}Input,`,
      `  create${pascal}InputSchema,`,
      `  ${camel}Schema,`,
      `} from "./schemas/${kebab}.schema";`,
    ].join("\n"),
  );
  indexExports.push(`export type { ${pascal}, ${pascal}Id } from "./types/${kebab}";`);

  files.push({
    path: `${base}/index.ts`,
    content: `${indexExports.join("\n")}\n`,
  });

  return { files, notes };
}

function buildComponent(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const kebab = toKebabCase(ctx.name);
  const pascal = toPascalCase(ctx.name);
  const notes: string[] = [];
  const dir = ctx.feature
    ? `${featureDir(toKebabCase(ctx.feature))}/components`
    : "src/components/shared";
  const directive = ctx.client ? `"use client";\n\n` : "";
  if (ctx.client) notes.push('Emitted as a Client Component ("use client").');
  else notes.push("Emitted as a Server Component (default).");

  const files: PlannedGeneratedFile[] = [
    {
      path: `${dir}/${kebab}.tsx`,
      content: `${directive}import type { ReactNode } from "react";

type ${pascal}Props = {
  children?: ReactNode;
};

export function ${pascal}({ children }: ${pascal}Props) {
  return <div className="flex flex-col gap-2">{children}</div>;
}
`,
    },
  ];

  if (has(ctx.modules, "testing")) {
    notes.push("Included colocated Vitest stub (testing module).");
    files.push({
      path: `${dir}/${kebab}.test.tsx`,
      content: `import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ${pascal} } from "./${kebab}";

describe("${pascal}", () => {
  it("renders children", () => {
    render(<${pascal}>Hello</${pascal}>);
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });
});
`,
    });
  }

  return { files, notes };
}

function buildHook(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const { kebab, camel } = normalizeHookName(ctx.name);
  const notes: string[] = [];
  const dir = ctx.feature ? `${featureDir(toKebabCase(ctx.feature))}/hooks` : "src/hooks";

  const files: PlannedGeneratedFile[] = [
    {
      path: `${dir}/${kebab}.ts`,
      content: `"use client";

import { useState } from "react";

export function ${camel}(initial = false) {
  const [value, setValue] = useState(initial);
  return { value, setValue, toggle: () => setValue((current) => !current) };
}
`,
    },
  ];

  if (has(ctx.modules, "testing")) {
    notes.push("Included colocated Vitest stub (testing module).");
    files.push({
      path: `${dir}/${kebab}.test.ts`,
      content: `import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ${camel} } from "./${kebab}";

describe("${camel}", () => {
  it("toggles the value", () => {
    const { result } = renderHook(() => ${camel}(false));
    act(() => {
      result.current.toggle();
    });
    expect(result.current.value).toBe(true);
  });
});
`,
    });
  }

  return { files, notes };
}

function buildService(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const baseName = stripServiceSuffix(ctx.name);
  const kebab = toKebabCase(baseName);
  const pascal = toPascalCase(baseName);
  const camel = toCamelCase(baseName);
  const notes: string[] = [];
  const path = `src/services/${kebab}.service.ts`;

  if (has(ctx.modules, "api")) {
    notes.push("Service binds to HttpClient from the api module.");
    return {
      files: [
        {
          path,
          content: `import { z } from "zod";

import type { HttpClient } from "@/lib/api/types";

const ${camel}Schema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
});
export type ${pascal} = z.output<typeof ${camel}Schema>;

export type ${pascal}ServiceOptions = {
  readonly signal?: AbortSignal;
};

export function create${pascal}Service(client: HttpClient) {
  return {
    get: (id: string, { signal }: ${pascal}ServiceOptions = {}) =>
      client.get(\`/${kebab}/\${encodeURIComponent(id)}\`, {
        schema: ${camel}Schema,
        signal,
      }),
  };
}

export type ${pascal}Service = ReturnType<typeof create${pascal}Service>;
`,
        },
      ],
      notes,
    };
  }

  notes.push("api module not installed — emitted a dependency-free stub.");
  return {
    files: [
      {
        path,
        content: `export type ${pascal} = {
  id: string;
  name: string;
};

/** Dependency-free placeholder. Add the api module for HttpClient integration. */
export function create${pascal}Service() {
  return {
    async get(id: string): Promise<${pascal}> {
      return { id, name: "${pascal}" };
    },
  };
}

export type ${pascal}Service = ReturnType<typeof create${pascal}Service>;
`,
      },
    ],
    notes,
  };
}

function buildStore(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  requireModule(ctx.modules, "zustand", "store");
  const baseName = stripStoreSuffix(ctx.name);
  const kebab = toKebabCase(baseName);
  const pascal = toPascalCase(baseName);
  const notes: string[] = ["Requires zustand module (verified)."];
  const dir = ctx.feature ? `${featureDir(toKebabCase(ctx.feature))}/stores` : "src/stores";

  return {
    files: [
      {
        path: `${dir}/${kebab}.store.ts`,
        content: `import { createStore } from "zustand";

export interface ${pascal}State {
  open: boolean;
}

export interface ${pascal}Actions {
  setOpen: (open: boolean) => void;
  toggle: () => void;
  reset: () => void;
}

export type ${pascal}Store = ${pascal}State & ${pascal}Actions;

export function create${pascal}Store(initialState: Partial<${pascal}State> = {}) {
  const initial: ${pascal}State = { open: initialState.open ?? false };

  return createStore<${pascal}Store>()((set) => ({
    ...initial,
    setOpen: (open) => set({ open }),
    toggle: () => set((state) => ({ open: !state.open })),
    reset: () => set(initial),
  }));
}
`,
      },
    ],
    notes,
  };
}

function buildSchema(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const baseName = stripSchemaSuffix(ctx.name);
  const kebab = toKebabCase(baseName);
  const pascal = toPascalCase(baseName);
  const camel = toCamelCase(baseName);
  const notes: string[] = [];
  const dir = ctx.feature ? `${featureDir(toKebabCase(ctx.feature))}/schemas` : "src/schemas";

  return {
    files: [
      {
        path: `${dir}/${kebab}.schema.ts`,
        content: `import { z } from "zod";

export const ${camel}Schema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
});
export type ${pascal} = z.output<typeof ${camel}Schema>;

export const create${pascal}InputSchema = ${camel}Schema.omit({ id: true });
export type Create${pascal}Input = z.input<typeof create${pascal}InputSchema>;
`,
      },
    ],
    notes,
  };
}

function buildQuery(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  requireModule(ctx.modules, "query", "query");
  if (!ctx.feature) {
    throw new CodegenError(
      "validation",
      "Generating a query requires --feature <name> (queries live under src/features/<feature>/api/).",
    );
  }
  const featureKebab = toKebabCase(ctx.feature);
  const baseName = toKebabCase(ctx.name);
  const pascal = toPascalCase(ctx.name);
  const camel = toCamelCase(ctx.name);
  const notes: string[] = ["Requires query module (verified)."];
  const base = `${featureDir(featureKebab)}/api`;

  return {
    files: [
      {
        path: `${base}/${baseName}.keys.ts`,
        content: `export const ${camel}Keys = {
  all: ["${featureKebab}", "${baseName}"] as const,
  lists: () => [...${camel}Keys.all, "list"] as const,
  list: (filters: Record<string, unknown> = {}) => [...${camel}Keys.lists(), filters] as const,
  details: () => [...${camel}Keys.all, "detail"] as const,
  detail: (id: string) => [...${camel}Keys.details(), id] as const,
};
`,
      },
      {
        path: `${base}/${baseName}.queries.ts`,
        content: `import { queryOptions } from "@tanstack/react-query";

import { ${camel}Keys } from "./${baseName}.keys";

/**
 * Bind these options to a feature API that accepts \`{ signal?: AbortSignal }\`.
 * Replace the placeholder fetchers with your \`create*Api\` methods.
 */
export function create${pascal}Queries(api: {
  list: (options?: { signal?: AbortSignal }) => Promise<unknown>;
  get: (id: string, options?: { signal?: AbortSignal }) => Promise<unknown>;
}) {
  return {
    list: (filters: Record<string, unknown> = {}) =>
      queryOptions({
        queryKey: ${camel}Keys.list(filters),
        queryFn: ({ signal }) => api.list({ signal }),
      }),
    detail: (id: string) =>
      queryOptions({
        queryKey: ${camel}Keys.detail(id),
        queryFn: ({ signal }) => api.get(id, { signal }),
      }),
  };
}

export type ${pascal}Queries = ReturnType<typeof create${pascal}Queries>;
`,
      },
    ],
    notes,
  };
}

function buildPage(ctx: TemplateContext): { files: PlannedGeneratedFile[]; notes: string[] } {
  const kebab = toKebabCase(ctx.name);
  const pascal = toPascalCase(ctx.name);
  const notes: string[] = [];
  // Allow multi-segment via path: "dashboard/settings"
  const segments = (ctx.path ?? kebab)
    .split(/[/\\]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => toKebabCase(part));
  if (segments.length === 0) {
    throw new CodegenError("validation", "Page path must not be empty.");
  }
  const relative = segments.join("/");
  const hasI18n = has(ctx.modules, "i18n");
  const appBase = hasI18n ? `src/app/[locale]/${relative}` : `src/app/${relative}`;
  if (hasI18n) notes.push("Placed under [locale] (i18n module).");
  else notes.push("Placed under src/app (no i18n module).");

  const featureImport =
    ctx.feature !== undefined
      ? `import { ${toPascalCase(ctx.feature)}Panel } from "@/features/${toKebabCase(ctx.feature)}";\n`
      : "";
  let bodyJsx = `<h1 className="text-2xl font-semibold tracking-tight">${pascal}</h1>
      <p className="text-sm text-muted-foreground">Scaffolded page.</p>`;

  if (ctx.feature) {
    const featureKebab = toKebabCase(ctx.feature);
    const featurePascal = toPascalCase(ctx.feature);
    bodyJsx = `<${featurePascal}Panel />`;
    notes.push(`Renders ${featurePascal}Panel from @/features/${featureKebab}.`);
  }

  if (hasI18n) {
    return {
      files: [
        {
          path: `${appBase}/page.tsx`,
          content: `import type { Metadata } from "next";

${featureImport}import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

export async function generateMetadata({
  params,
}: {
  params: LocaleParams;
}): Promise<Metadata> {
  await resolveRequestLocale(params);
  return { title: "${pascal}" };
}

export default async function ${pascal}Page({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      ${bodyJsx}
    </main>
  );
}
`,
        },
      ],
      notes,
    };
  }

  return {
    files: [
      {
        path: `${appBase}/page.tsx`,
        content: `${featureImport}export default function ${pascal}Page() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      ${bodyJsx}
    </main>
  );
}
`,
      },
    ],
    notes,
  };
}
