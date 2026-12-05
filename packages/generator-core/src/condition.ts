/**
 * Module file conditions. A file is staged when every listed module is selected.
 *
 * Forms:
 * - `has:<moduleId>` — one module (e.g. `has:seo`)
 * - `has:<moduleId>+<moduleId>+…` — all modules required (e.g. `has:seo+theme`)
 */
const MODULE_ID = "[a-z][a-z0-9]*(?:-[a-z0-9]+)*";
const CONDITION_PATTERN = new RegExp(`^has:(${MODULE_ID})(?:\\+(${MODULE_ID}))*$`);

export function parseHasCondition(condition: string): string[] {
  if (!CONDITION_PATTERN.test(condition)) {
    throw new Error(
      `Unsupported file condition "${condition}" (expected has:<moduleId> or has:<a>+<b>)`,
    );
  }
  return condition.slice("has:".length).split("+");
}

export function conditionSatisfied(
  condition: string | undefined,
  selected: ReadonlySet<string>,
): boolean {
  if (condition === undefined) return true;
  return parseHasCondition(condition).every((moduleId) => selected.has(moduleId));
}
