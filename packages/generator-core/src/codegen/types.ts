export const SCHEMATIC_IDS = [
  "feature",
  "component",
  "hook",
  "service",
  "store",
  "schema",
  "query",
  "page",
] as const;

export type SchematicId = (typeof SCHEMATIC_IDS)[number];

export function isSchematicId(value: string): value is SchematicId {
  return (SCHEMATIC_IDS as readonly string[]).includes(value);
}

export type InstalledModules = ReadonlySet<string>;

export type PlannedGeneratedFile = {
  /** POSIX path relative to the project root. */
  path: string;
  content: string;
};

export type GeneratePlan = {
  schematic: SchematicId;
  name: string;
  files: PlannedGeneratedFile[];
  /** Human-readable notes (e.g. module adaptations). */
  notes: string[];
};

export type PlanGenerateInput = {
  projectRoot: string;
  schematic: SchematicId;
  name: string;
  modules: readonly string[];
  /** Colocate under an existing feature (component/hook/store/schema/query). */
  feature?: string;
  /** Emit `"use client"` for components. */
  client?: boolean;
  /** Optional route group / path under app (page only), e.g. `dashboard/settings`. */
  path?: string;
};

export type ApplyGenerateInput = PlanGenerateInput & {
  dryRun?: boolean;
};

export type ApplyGenerateResult = {
  plan: GeneratePlan;
  applied: boolean;
  written: string[];
};

export class CodegenError extends Error {
  readonly code: "validation" | "collision" | "missing-module" | "missing-feature" | "unsafe-path";

  constructor(code: CodegenError["code"], message: string) {
    super(message);
    this.name = "CodegenError";
    this.code = code;
  }
}
