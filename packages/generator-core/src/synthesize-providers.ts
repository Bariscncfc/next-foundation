import type { ModuleManifest } from "./manifest.js";

type ProviderIntegration = Extract<ModuleManifest["integrations"][number], { kind: "provider" }>;

function compareProviders(a: ProviderIntegration, b: ProviderIntegration): number {
  if (a.order !== b.order) return a.order - b.order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function indentBlock(text: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line.length === 0 ? line : `${pad}${line}`))
    .join("\n");
}

/**
 * Synthesize `src/providers/app-providers.tsx` from selected provider integrations.
 * Locale (`NextIntlClientProvider`) stays in the i18n locale layout; Auth is mounted by routes.
 * UI also mounts `Toaster`; monitoring mounts `WebVitalsGate`.
 */
export function synthesizeAppProviders(
  manifests: readonly ModuleManifest[],
  selected: ReadonlySet<string>,
): string {
  const providers = manifests
    .flatMap((manifest) =>
      manifest.integrations.filter(
        (integration): integration is ProviderIntegration => integration.kind === "provider",
      ),
    )
    .filter((provider) => provider.id !== "locale" && provider.id !== "auth")
    .sort(compareProviders);

  const importSpecs: Array<{ exportName: string; importPath: string }> = [];
  for (const provider of providers) {
    importSpecs.push({ exportName: provider.exportName, importPath: provider.importPath });
  }
  if (selected.has("ui")) {
    importSpecs.push({ exportName: "Toaster", importPath: "@/components/ui/sonner" });
  }
  if (selected.has("monitoring")) {
    importSpecs.push({
      exportName: "WebVitalsGate",
      importPath: "@/components/shared/web-vitals-gate",
    });
  }
  importSpecs.sort((a, b) =>
    a.importPath < b.importPath ? -1 : a.importPath > b.importPath ? 1 : 0,
  );
  const importLines = importSpecs.map(
    (entry) => `import { ${entry.exportName} } from "${entry.importPath}";`,
  );

  const usesLocale = providers.some((provider) => provider.id === "query");
  const usesNonce = providers.some((provider) => provider.id === "theme");
  const params = ["children"];
  if (usesLocale) params.push("locale");
  if (usesNonce) params.push("nonce");

  let inner = "{children}";
  for (const provider of [...providers].reverse()) {
    // Keep a single-line child when the body is only `{children}` (Prettier's preferred form).
    const simpleChild = inner === "{children}";
    if (provider.id === "theme") {
      inner = simpleChild
        ? `<${provider.exportName} nonce={nonce}>{children}</${provider.exportName}>`
        : `<${provider.exportName} nonce={nonce}>\n${indentBlock(inner, 2)}\n</${provider.exportName}>`;
      continue;
    }
    if (provider.id === "query") {
      inner = simpleChild
        ? `<${provider.exportName} cachePartition={locale}>{children}</${provider.exportName}>`
        : `<${provider.exportName} cachePartition={locale}>\n${indentBlock(inner, 2)}\n</${provider.exportName}>`;
      continue;
    }
    inner = simpleChild
      ? `<${provider.exportName}>{children}</${provider.exportName}>`
      : `<${provider.exportName}>\n${indentBlock(inner, 2)}\n</${provider.exportName}>`;
  }

  const siblings: string[] = [];
  if (selected.has("ui")) siblings.push("<Toaster />");
  if (selected.has("monitoring")) siblings.push("<WebVitalsGate />");

  const body =
    siblings.length === 0
      ? `  return (\n${indentBlock(inner, 4)}\n  );`
      : `  return (\n    <>\n${indentBlock(inner, 6)}\n${siblings.map((line) => `      ${line}`).join("\n")}\n    </>\n  );`;

  return `import type { ReactNode } from "react";

${importLines.join("\n")}

export interface AppProvidersProps {
  readonly children: ReactNode;
  /** Active locale when the i18n module is composed in. */
  readonly locale?: string;
  /** CSP nonce when \`CSP_MODE=nonce\`. */
  readonly nonce?: string;
}

/**
 * Composed application providers. Generated from selected module integrations — do not edit by
 * hand if you expect module installs to refresh this file.
 */
export function AppProviders({ ${params.join(", ")} }: AppProvidersProps) {
${body}
}
`;
}
