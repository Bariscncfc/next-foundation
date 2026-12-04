/**
 * Single dependency version catalog for all module manifests in a release.
 * Module manifests must reference package names that exist here; ranges are
 * taken from this catalog so two modules never request incompatible versions.
 */
export const DEPENDENCY_CATALOG = {
  // Runtime
  "@hookform/resolvers": "^7.0.9",
  "@opentelemetry/api": "~1.9.0",
  "@opentelemetry/api-logs": "^0.208.0",
  "@opentelemetry/instrumentation": "^0.208.0",
  "@opentelemetry/resources": "^2.0.0",
  "@opentelemetry/sdk-logs": "^0.208.0",
  "@opentelemetry/sdk-metrics": "^2.0.0",
  "@opentelemetry/sdk-trace-base": "^2.0.0",
  "@tanstack/react-query": "^5.108.4",
  "@tanstack/react-query-devtools": "^5.108.4",
  "@tanstack/react-table": "^8.21.3",
  "@vercel/otel": "^2.3.0",
  "class-variance-authority": "^0.7.1",
  clsx: "^2.1.1",
  "date-fns": "^4.4.0",
  "lucide-react": "^1.82.0",
  "next-intl": "^4.16.2",
  "next-themes": "^0.4.6",
  "radix-ui": "^1.8.1",
  "react-day-picker": "^10.0.2",
  "react-hook-form": "^7.92.0",
  "server-only": "^0.0.1",
  sonner: "^2.0.8",
  "tailwind-merge": "^3.7.1",
  zod: "^4.6.7",
  zustand: "^5.1.0",
  // Dev
  "@playwright/test": "^1.55.0",
  "@testing-library/jest-dom": "^6.9.1",
  "@testing-library/react": "^16.3.0",
  "@testing-library/user-event": "^14.6.1",
  "@vitejs/plugin-react": "^5.1.1",
  "@vitest/coverage-v8": "5.1.2",
  jsdom: "^26.1.0",
  msw: "^2.12.4",
  "schema-dts": "^2.1.0",
  shadcn: "^4.23.1",
  "tw-animate-css": "^1.4.0",
  vite: "^7.1.12",
  vitest: "5.1.2",
} as const;

export type CatalogPackageName = keyof typeof DEPENDENCY_CATALOG;

export function catalogVersion(name: CatalogPackageName): string {
  return DEPENDENCY_CATALOG[name];
}

export function isCatalogPackage(name: string): name is CatalogPackageName {
  return Object.prototype.hasOwnProperty.call(DEPENDENCY_CATALOG, name);
}
