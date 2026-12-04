import { z } from "zod";

import { DEPENDENCY_CATALOG, isCatalogPackage } from "./dependency-catalog.js";

const moduleIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, "Module id must be kebab-case");

const semverSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "Expected a semantic version");

const overwritePolicySchema = z.enum(["error", "prompt", "skip-if-identical"]);

const fileEntrySchema = z.object({
  source: z.string().min(1),
  target: z
    .string()
    .min(1)
    .refine((value) => !value.startsWith("/") && !value.includes("\\"), {
      message: "target must be a POSIX-relative path",
    }),
  condition: z.string().min(1).optional(),
  overwritePolicy: overwritePolicySchema,
});

const packageJsonScriptsOpSchema = z.object({
  type: z.literal("package-json-scripts"),
  scripts: z.record(z.string(), z.string()),
});

const nextConfigOpSchema = z.object({
  type: z.literal("next-config"),
  patchId: z.string().min(1),
  options: z.record(z.string(), z.unknown()),
});

const providerWrapOpSchema = z.object({
  type: z.literal("provider-wrap"),
  providerName: z.string().min(1),
  importPath: z.string().min(1),
  order: z.number().int(),
});

const cssOpSchema = z.object({
  type: z.enum(["css-import", "css-tokens"]),
  source: z.string().min(1),
});

const gitignoreOpSchema = z.object({
  type: z.literal("gitignore-append"),
  entries: z.array(z.string().min(1)).min(1),
});

const configOperationSchema = z.discriminatedUnion("type", [
  packageJsonScriptsOpSchema,
  nextConfigOpSchema,
  providerWrapOpSchema,
  cssOpSchema,
  gitignoreOpSchema,
]);

const envVarSchema = z
  .object({
    key: z.string().min(1),
    scope: z.enum(["server", "client"]),
    zodExpression: z.string().min(1),
    exampleValue: z.string(),
    description: z.string().min(1),
    required: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.scope === "client" && !value.key.startsWith("NEXT_PUBLIC_")) {
      ctx.addIssue({
        code: "custom",
        message: "Client env keys must use the NEXT_PUBLIC_ prefix",
        path: ["key"],
      });
    }
  });

/** Composable integration contracts declared by modules (applied by later composition phases). */
const providerIntegrationSchema = z.object({
  kind: z.literal("provider"),
  id: z.string().min(1),
  importPath: z.string().min(1),
  exportName: z.string().min(1),
  order: z.number().int(),
  /** Parent slot in the provider tree (for example "root" or "locale"). */
  slot: z.enum(["root", "locale", "app"]),
});

const proxyIntegrationSchema = z.object({
  kind: z.literal("proxy"),
  id: z.string().min(1),
  importPath: z.string().min(1),
  exportName: z.string().min(1),
  order: z.number().int(),
  role: z.enum(["locale", "authorize", "headers", "csp"]),
});

const layoutIntegrationSchema = z.object({
  kind: z.literal("layout"),
  id: z.string().min(1),
  importPath: z.string().min(1),
  exportName: z.string().min(1),
  slot: z.enum(["document", "shell", "nav", "user-menu"]),
});

const envIntegrationSchema = z.object({
  kind: z.literal("environment"),
  vars: z.array(envVarSchema),
});

const configIntegrationSchema = z.object({
  kind: z.literal("configuration"),
  operations: z.array(configOperationSchema),
});

export const integrationRequirementSchema = z.discriminatedUnion("kind", [
  providerIntegrationSchema,
  proxyIntegrationSchema,
  layoutIntegrationSchema,
  envIntegrationSchema,
  configIntegrationSchema,
]);

const catalogDepsSchema = z.record(z.string(), z.string()).superRefine((deps, ctx) => {
  for (const [name, version] of Object.entries(deps)) {
    if (!isCatalogPackage(name)) {
      ctx.addIssue({
        code: "custom",
        message: `Package "${name}" is not in the Next Foundation dependency catalog`,
        path: [name],
      });
      continue;
    }
    const catalog = DEPENDENCY_CATALOG[name];
    if (version !== catalog) {
      ctx.addIssue({
        code: "custom",
        message: `Package "${name}" must use catalog version "${catalog}" (got "${version}")`,
        path: [name],
      });
    }
  }
});

export const moduleManifestSchema = z
  .object({
    id: moduleIdSchema,
    version: semverSchema,
    name: z.string().min(1),
    description: z.string().min(1),
    requires: z.array(moduleIdSchema),
    conflicts: z.array(moduleIdSchema),
    enhances: z.array(moduleIdSchema).optional(),
    dependencies: catalogDepsSchema,
    devDependencies: catalogDepsSchema,
    compatibility: z.object({
      foundationVersion: z.string().min(1),
      nextjs: z.string().min(1),
      node: z.string().min(1),
    }),
    files: z.array(fileEntrySchema),
    configOperations: z.array(configOperationSchema),
    envVars: z.array(envVarSchema),
    integrations: z.array(integrationRequirementSchema).default([]),
    validation: z.object({
      requiredFiles: z.array(z.string().min(1)),
      requiredPackages: z.array(z.string().min(1)),
      typecheck: z.boolean(),
    }),
  })
  .superRefine((manifest, ctx) => {
    if (manifest.requires.includes(manifest.id)) {
      ctx.addIssue({
        code: "custom",
        message: "A module cannot require itself",
        path: ["requires"],
      });
    }
    if (manifest.conflicts.includes(manifest.id)) {
      ctx.addIssue({
        code: "custom",
        message: "A module cannot conflict with itself",
        path: ["conflicts"],
      });
    }
    const requireSet = new Set(manifest.requires);
    for (const conflict of manifest.conflicts) {
      if (requireSet.has(conflict)) {
        ctx.addIssue({
          code: "custom",
          message: `Module both requires and conflicts with "${conflict}"`,
          path: ["conflicts"],
        });
      }
    }
  });

export type ModuleManifest = z.infer<typeof moduleManifestSchema>;
export type IntegrationRequirement = z.infer<typeof integrationRequirementSchema>;
export type ModuleFileEntry = z.infer<typeof fileEntrySchema>;
export type ConfigOperation = z.infer<typeof configOperationSchema>;
export type ModuleEnvVar = z.infer<typeof envVarSchema>;

export function parseModuleManifest(input: unknown): ModuleManifest {
  return moduleManifestSchema.parse(input);
}

export function safeParseModuleManifest(input: unknown) {
  return moduleManifestSchema.safeParse(input);
}
