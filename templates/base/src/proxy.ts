// Next.js Proxy (formerly Middleware): locale routing, an optional preliminary auth redirect, and
// the runtime `noindex` header for deployments that must not be indexed.
import { createLocaleProxy } from "@/i18n/proxy";
import { resolveAuthCookieConfig } from "@/lib/auth/server/cookies";
import { evaluateAuthProxyRequest } from "@/lib/auth/server/proxy";
import { NOINDEX_HEADER_VALUE } from "@/lib/seo/indexing";
import { getIndexingPolicy } from "@/lib/seo/indexing.server";

const cookieConfig = resolveAuthCookieConfig({
  isProduction: process.env.NODE_ENV === "production",
});

export default createLocaleProxy({
  authorize: (request) =>
    evaluateAuthProxyRequest(request, {
      cookieConfig,
      loginPath: "/login",
      // Locale-independent prefixes, for example ["/dashboard", "/account"] and ["/login"].
      protectedPrefixes: [],
      guestOnlyPrefixes: [],
    }),
  responseHeaders: (): Record<string, string> =>
    getIndexingPolicy().indexable ? {} : { "X-Robots-Tag": NOINDEX_HEADER_VALUE },
});

export const config = {
  // Everything except API routes, framework internals, and files with an extension (static assets,
  // robots.txt, sitemap.xml, icons). Paths with a dot never reach the Proxy, so their routes must
  // not rely on it; server-side authorization applies everywhere regardless.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
