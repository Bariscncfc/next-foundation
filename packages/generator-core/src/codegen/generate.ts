import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { NamingError, toKebabCase } from "../naming.js";
import { assertSafeProjectPath } from "../path-safety.js";
import { buildGeneratedFiles } from "./templates.js";
import {
  type ApplyGenerateInput,
  type ApplyGenerateResult,
  CodegenError,
  type GeneratePlan,
  type PlanGenerateInput,
} from "./types.js";

function toModulesSet(modules: readonly string[]): ReadonlySet<string> {
  return new Set(modules);
}

function assertFeatureExists(projectRoot: string, feature: string): string {
  const kebab = toKebabCase(feature);
  const featureRoot = path.join(projectRoot, "src", "features", kebab);
  if (!existsSync(featureRoot)) {
    throw new CodegenError(
      "missing-feature",
      `Feature "${kebab}" does not exist at src/features/${kebab}. Create it with: next-foundation-cli generate feature ${kebab}`,
    );
  }
  return kebab;
}

/**
 * Plan generated files for a schematic. Read-only against the filesystem except
 * for existence checks (feature presence + collision detection).
 */
export function planGenerate(input: PlanGenerateInput): GeneratePlan {
  try {
    const modules = toModulesSet(input.modules);
    const feature =
      input.feature !== undefined
        ? assertFeatureExists(input.projectRoot, input.feature)
        : undefined;

    if (
      (input.schematic === "component" ||
        input.schematic === "hook" ||
        input.schematic === "store" ||
        input.schematic === "schema") &&
      input.feature !== undefined
    ) {
      // feature already validated above
    }

    const { files, notes } = buildGeneratedFiles({
      schematic: input.schematic,
      name: input.name,
      modules,
      feature,
      client: input.client,
      path: input.path,
    });

    const collisions: string[] = [];
    for (const file of files) {
      let absolute: string;
      try {
        absolute = assertSafeProjectPath(input.projectRoot, file.path);
      } catch (error) {
        throw new CodegenError(
          "unsafe-path",
          error instanceof Error ? error.message : String(error),
        );
      }
      if (existsSync(absolute)) {
        collisions.push(file.path);
      }
    }
    if (collisions.length > 0) {
      throw new CodegenError(
        "collision",
        `Refusing to overwrite existing file(s): ${collisions.join(", ")}. Choose a new name or remove the file first.`,
      );
    }

    return {
      schematic: input.schematic,
      name: input.name,
      files: files.map((file) => ({
        path: file.path,
        content: file.content,
      })),
      notes,
    };
  } catch (error) {
    if (error instanceof CodegenError) throw error;
    if (error instanceof NamingError) {
      throw new CodegenError("validation", error.message);
    }
    throw error;
  }
}

/**
 * Write planned files. Never overwrites. Dry-run returns the plan without writes.
 */
export function applyGenerate(input: ApplyGenerateInput): ApplyGenerateResult {
  const plan = planGenerate(input);
  if (input.dryRun) {
    return { plan, applied: false, written: [] };
  }

  const written: string[] = [];
  for (const file of plan.files) {
    const absolute = assertSafeProjectPath(input.projectRoot, file.path);
    if (existsSync(absolute)) {
      throw new CodegenError("collision", `Refusing to overwrite existing file: ${file.path}`);
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, file.content, "utf8");
    written.push(file.path);
  }

  return { plan, applied: true, written };
}
