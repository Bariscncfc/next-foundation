/**
 * Naming helpers for code generators. Filenames stay kebab-case (cross-platform
 * case-insensitive FS safety); exports follow PascalCase / camelCase conventions.
 */

const UNSAFE = /[\0/\\]/;
const SEGMENT = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
const CAMEL = /^[a-z][A-Za-z0-9]*$/;

export class NamingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NamingError";
  }
}

/** Split mixed identifiers into lowercase word tokens. */
export function tokenizeIdentifier(raw: string): string[] {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new NamingError("Name must not be empty.");
  }
  if (UNSAFE.test(trimmed) || trimmed.includes("..")) {
    throw new NamingError(
      `Refusing unsafe name "${raw}" (path separators and ".." are not allowed).`,
    );
  }
  const normalized = trimmed
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/[_\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  if (normalized.length === 0 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
    throw new NamingError(
      `Invalid name "${raw}". Use letters, digits, hyphens, or camel/PascalCase (e.g. users, user-groups, ProductCard).`,
    );
  }
  return normalized.split("-");
}

export function toKebabCase(raw: string): string {
  return tokenizeIdentifier(raw).join("-");
}

export function toPascalCase(raw: string): string {
  return tokenizeIdentifier(raw)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

export function toCamelCase(raw: string): string {
  const pascal = toPascalCase(raw);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function assertKebabSegment(value: string, label: string): void {
  if (!SEGMENT.test(value)) {
    throw new NamingError(`${label} must be kebab-case (got "${value}"). Example: user-groups.`);
  }
}

export function assertPascalName(value: string, label: string): void {
  if (!PASCAL.test(value.trim())) {
    throw new NamingError(`${label} must be PascalCase (got "${value}"). Example: ProductCard.`);
  }
}

export function assertCamelName(value: string, label: string): void {
  if (!CAMEL.test(value.trim())) {
    throw new NamingError(`${label} must be camelCase (got "${value}"). Example: productService.`);
  }
}

/** Hook export name: requires a `use` prefix and at least one more character. */
export function normalizeHookName(raw: string): { kebab: string; camel: string } {
  const camel = toCamelCase(raw.startsWith("use") || raw.startsWith("Use") ? raw : `use-${raw}`);
  if (!camel.startsWith("use") || camel === "use" || !/^use[A-Z]/.test(camel)) {
    throw new NamingError(
      `Hook name must be camelCase with a use* prefix (got "${raw}"). Example: useProducts.`,
    );
  }
  const rest = camel.slice(3);
  const kebab = `use-${toKebabCase(rest)}`;
  return { kebab, camel };
}

export function stripServiceSuffix(raw: string): string {
  return raw.replace(/\.service$/i, "").replace(/Service$/i, "");
}

export function stripStoreSuffix(raw: string): string {
  return raw.replace(/\.store$/i, "").replace(/Store$/i, "");
}

export function stripSchemaSuffix(raw: string): string {
  return raw.replace(/\.schema$/i, "").replace(/Schema$/i, "");
}
