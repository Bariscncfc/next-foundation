import { z } from "zod";

/** Module ids that exist in the catalog but are unfinished stubs and must not appear in profiles or overrides. */
export const NON_SELECTABLE_MODULES = ["openapi", "storybook"] as const;

export type NonSelectableModule = (typeof NON_SELECTABLE_MODULES)[number];

const moduleIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, "Module id must be kebab-case");

const profileIdSchema = z.enum(["minimal", "enterprise", "saas", "public-web"]);

const layoutDefaultSchema = z.enum(["none", "dashboard", "public", "mixed"]);

const indexingDefaultSchema = z.enum(["noindex", "index"]);

export const profileManifestSchema = z
  .object({
    id: profileIdSchema,
    version: z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "Expected a semantic version"),
    name: z.string().min(1),
    description: z.string().min(1),
    /** Modules installed by default when the profile is selected. */
    modules: z.array(moduleIdSchema),
    /** Compatible add-ons surfaced as recommendations (CLI / docs); not auto-installed. */
    recommended: z.array(moduleIdSchema).default([]),
    metadata: z.object({
      targetUseCase: z.string().min(1),
      layoutDefault: layoutDefaultSchema,
      indexingDefault: indexingDefaultSchema,
    }),
  })
  .superRefine((profile, ctx) => {
    const modules = new Set(profile.modules);
    if (modules.size !== profile.modules.length) {
      ctx.addIssue({
        code: "custom",
        message: "Profile modules must be unique",
        path: ["modules"],
      });
    }
    const recommended = new Set(profile.recommended);
    if (recommended.size !== profile.recommended.length) {
      ctx.addIssue({
        code: "custom",
        message: "Profile recommended modules must be unique",
        path: ["recommended"],
      });
    }
    for (const id of profile.recommended) {
      if (modules.has(id)) {
        ctx.addIssue({
          code: "custom",
          message: `Module "${id}" cannot be both included and recommended`,
          path: ["recommended"],
        });
      }
    }
    for (const id of [...profile.modules, ...profile.recommended]) {
      if ((NON_SELECTABLE_MODULES as readonly string[]).includes(id)) {
        ctx.addIssue({
          code: "custom",
          message: `Module "${id}" is unfinished and cannot be selected in a profile`,
          path: ["modules"],
        });
      }
    }
  });

export type ProfileId = z.infer<typeof profileIdSchema>;
export type ProfileManifest = z.infer<typeof profileManifestSchema>;
export type ProfileLayoutDefault = z.infer<typeof layoutDefaultSchema>;
export type ProfileIndexingDefault = z.infer<typeof indexingDefaultSchema>;

export function parseProfileManifest(input: unknown): ProfileManifest {
  return profileManifestSchema.parse(input);
}

export function safeParseProfileManifest(input: unknown) {
  return profileManifestSchema.safeParse(input);
}

export function isNonSelectableModule(id: string): id is NonSelectableModule {
  return (NON_SELECTABLE_MODULES as readonly string[]).includes(id);
}
