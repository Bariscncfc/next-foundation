import type { ModuleManifest } from "./manifest.js";

type NextConfigOp = Extract<ModuleManifest["configOperations"][number], { type: "next-config" }>;

/** Synthesize `next.config.ts` from base security headers plus module next-config operations. */
export function synthesizeNextConfig(
  manifests: readonly ModuleManifest[],
  selected: ReadonlySet<string>,
): string {
  const patches = manifests.flatMap((manifest) =>
    manifest.configOperations.filter(
      (operation): operation is NextConfigOp => operation.type === "next-config",
    ),
  );

  const intl = patches.find((patch) => patch.patchId === "next-intl-plugin");
  const requestConfig =
    typeof intl?.options.requestConfig === "string"
      ? intl.options.requestConfig
      : selected.has("i18n")
        ? "./src/i18n/request.ts"
        : undefined;

  // Match templates/base: standalone output is always declared (Docker/Vercel-safe no-op otherwise).
  const configLines = [
    `  reactStrictMode: true,`,
    `  poweredByHeader: false,`,
    `  output: "standalone",`,
  ];
  configLines.push(`  headers() {`);
  configLines.push(
    `    return Promise.resolve([{ source: "/:path*", headers: buildSecurityHeaders(securityConfig) }]);`,
  );
  configLines.push(`  },`);

  if (requestConfig !== undefined) {
    return `import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { securityConfig } from "./src/config/security";
import { buildSecurityHeaders } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
${configLines.join("\n")}
};

const withNextIntl = createNextIntlPlugin(${JSON.stringify(requestConfig)});

export default withNextIntl(nextConfig);
`;
  }

  return `import type { NextConfig } from "next";

import { securityConfig } from "./src/config/security";
import { buildSecurityHeaders } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
${configLines.join("\n")}
};

export default nextConfig;
`;
}
