// Message catalogs live in `messages/<locale>/<namespace>.json`. The namespace name equals the file
// name, and English (`defaultLocale`) defines the keys: it types every `t()` call, and the i18n tests
// require every other locale to have exactly the same keys.
import type auth from "../../messages/en/auth.json";
import type common from "../../messages/en/common.json";
import type dataTable from "../../messages/en/data-table.json";
import type errors from "../../messages/en/errors.json";
import type forms from "../../messages/en/forms.json";
import type home from "../../messages/en/home.json";
import type metadata from "../../messages/en/metadata.json";
import type navigation from "../../messages/en/navigation.json";
import type validation from "../../messages/en/validation.json";
import type { Locale } from "./config";

export interface Messages {
  readonly common: typeof common;
  readonly navigation: typeof navigation;
  readonly auth: typeof auth;
  readonly validation: typeof validation;
  readonly errors: typeof errors;
  readonly forms: typeof forms;
  readonly "data-table": typeof dataTable;
  readonly metadata: typeof metadata;
  readonly home: typeof home;
}

export type Namespace = keyof Messages;

/** Every namespace, in load order. Add new namespaces here and to `Messages`. */
export const namespaces = [
  "common",
  "navigation",
  "auth",
  "validation",
  "errors",
  "forms",
  "data-table",
  "metadata",
  "home",
] as const satisfies readonly Namespace[];

/**
 * Namespaces sent to the browser from the locale layout. Keep this list short: every namespace here
 * is serialized into each page. Subtrees that need more client translations wrap themselves in
 * `ClientMessagesProvider` with only the namespaces they use.
 */
export const rootClientNamespaces = ["common", "errors"] as const satisfies readonly Namespace[];

/** Loads one locale's catalogs. Server-only in practice: it is called from `request.ts`. */
export async function loadMessages(locale: Locale): Promise<Messages> {
  const entries = await Promise.all(
    namespaces.map(async (namespace) => {
      const catalog = (await import(`../../messages/${locale}/${namespace}.json`)) as {
        default: unknown;
      };
      return [namespace, catalog.default] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as Messages;
}

/** The subset of `messages` for the given namespaces (for scoped client providers). */
export function pickMessages<TNamespace extends Namespace>(
  messages: Partial<Messages>,
  selected: readonly TNamespace[],
): Pick<Messages, TNamespace> {
  const picked: Partial<Messages> = {};
  for (const namespace of selected) {
    const value = messages[namespace];
    if (value !== undefined) Object.assign(picked, { [namespace]: value });
  }
  return picked as Pick<Messages, TNamespace>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Deep-merges `overrides` onto `base` without mutating either. Used for the production fallback:
 * keys missing in a locale show the default-locale text instead of a raw key.
 */
export function mergeMessages<T>(base: T, overrides: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(overrides)) {
    return (overrides === undefined ? base : overrides) as T;
  }
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    result[key] = mergeMessages(result[key], value);
  }
  return result as T;
}
