import type { ModuleManifest } from "./manifest.js";

type ProxyIntegration = Extract<ModuleManifest["integrations"][number], { kind: "proxy" }>;

function compareProxy(a: ProxyIntegration, b: ProxyIntegration): number {
  if (a.order !== b.order) return a.order - b.order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Synthesize `src/proxy.ts` from selected proxy integrations plus base security/CSP. */
export function synthesizeProxy(
  manifests: readonly ModuleManifest[],
  selected: ReadonlySet<string>,
): string {
  const proxies = manifests
    .flatMap((manifest) =>
      manifest.integrations.filter(
        (integration): integration is ProxyIntegration => integration.kind === "proxy",
      ),
    )
    .sort(compareProxy);

  const hasLocale = selected.has("i18n") || proxies.some((entry) => entry.role === "locale");
  const authorize = proxies.find((entry) => entry.role === "authorize");
  const hasSeo = selected.has("seo");

  if (hasLocale) {
    const imports = [
      `import { securityConfig } from "@/config/security";`,
      `import { createLocaleProxy } from "@/i18n/proxy";`,
    ];
    if (authorize) {
      imports.push(`import { resolveAuthCookieConfig } from "@/lib/auth/server/cookies";`);
      imports.push(`import { ${authorize.exportName} } from "${authorize.importPath}";`);
    }
    imports.push(`import { createNonce } from "@/lib/security/csp";`);
    imports.push(`import { buildNonceCspHeaders } from "@/lib/security/headers";`);
    if (hasSeo) {
      imports.push(`import { NOINDEX_HEADER_VALUE } from "@/lib/seo/indexing";`);
      imports.push(`import { getIndexingPolicy } from "@/lib/seo/indexing.server";`);
    }
    // Sort by module specifier (path inside quotes), matching simple-import-sort.
    imports.sort((a, b) => {
      const pathA = /from "([^"]+)"/.exec(a)?.[1] ?? a;
      const pathB = /from "([^"]+)"/.exec(b)?.[1] ?? b;
      return pathA < pathB ? -1 : pathA > pathB ? 1 : 0;
    });

    const authBlock = authorize
      ? `const cookieConfig = resolveAuthCookieConfig({
  isProduction: process.env.NODE_ENV === "production",
});

`
      : "";

    const authorizeOpt = authorize
      ? `  authorize: (request) =>
    ${authorize.exportName}(request, {
      cookieConfig,
      loginPath: "/login",
      protectedPrefixes: [],
      guestOnlyPrefixes: ["/login"],
    }),`
      : "";

    const responseHeaders = hasSeo
      ? `  responseHeaders: (): Record<string, string> =>
    getIndexingPolicy().indexable ? {} : { "X-Robots-Tag": NOINDEX_HEADER_VALUE },`
      : "";

    return `${imports.join("\n")}

${authBlock}export default createLocaleProxy({
${authorizeOpt}
  scopedHeaders:
    securityConfig.cspMode === "nonce"
      ? () => buildNonceCspHeaders(securityConfig, createNonce())
      : undefined,
${responseHeaders}
});

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\\\..*).*)"],
};
`;
  }

  if (authorize) {
    return `import { type NextRequest, NextResponse } from "next/server";

import { securityConfig } from "@/config/security";
import { resolveAuthCookieConfig } from "@/lib/auth/server/cookies";
import { ${authorize.exportName} } from "${authorize.importPath}";
import { createNonce, CSP_NONCE_HEADER } from "@/lib/security/csp";
import { buildNonceCspHeaders } from "@/lib/security/headers";

const cookieConfig = resolveAuthCookieConfig({
  isProduction: process.env.NODE_ENV === "production",
});

export default function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.delete(CSP_NONCE_HEADER);

  const authDecision = ${authorize.exportName}(
    {
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
      cookies: request.cookies,
      returnTo: \`\${request.nextUrl.pathname}\${request.nextUrl.search}\`,
    },
    {
      cookieConfig,
      loginPath: "/login",
      protectedPrefixes: [],
      guestOnlyPrefixes: ["/login"],
    },
  );
  if (authDecision.action === "redirect") {
    return NextResponse.redirect(new URL(authDecision.destination, request.url));
  }

  if (securityConfig.cspMode === "static") return NextResponse.next({ request: { headers } });
  const scoped = buildNonceCspHeaders(securityConfig, createNonce());
  for (const [key, value] of Object.entries(scoped.request)) headers.set(key, value);
  const response = NextResponse.next({ request: { headers } });
  for (const [key, value] of Object.entries(scoped.response)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
`;
  }

  return `import { type NextRequest, NextResponse } from "next/server";

import { securityConfig } from "@/config/security";
import { createNonce, CSP_NONCE_HEADER } from "@/lib/security/csp";
import { buildNonceCspHeaders } from "@/lib/security/headers";

export default function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.delete(CSP_NONCE_HEADER);

  if (securityConfig.cspMode === "static") return NextResponse.next({ request: { headers } });
  const scoped = buildNonceCspHeaders(securityConfig, createNonce());
  for (const [key, value] of Object.entries(scoped.request)) headers.set(key, value);
  const response = NextResponse.next({ request: { headers } });
  for (const [key, value] of Object.entries(scoped.response)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg).*)"],
};
`;
}
