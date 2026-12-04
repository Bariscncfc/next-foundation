// Locale-aware Proxy composition: an optional preliminary authorization check, then next-intl's
// locale negotiation (redirects, rewrites, `NEXT_LOCALE` cookie), then optional response headers.
// Authorization and SEO are injected by `src/proxy.ts`, so this module works with or without them.
import { type NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";

import { ensureRequestIdHeader, REQUEST_ID_HEADER } from "@/lib/monitoring/correlation";

import type { Locale } from "./config";
import { localizePathname, splitLocaleFromPathname } from "./paths";
import { routing } from "./routing";

export interface ProxyAuthorizationRequest {
  /** Pathname without the locale prefix (`/dashboard`), for matching route prefixes. */
  readonly pathname: string;
  readonly search: string;
  /** Full localized path and query (`/tr/dashboard?tab=1`), used as the sign-in `returnTo`. */
  readonly returnTo: string;
  readonly locale: Locale;
  readonly cookies: NextRequest["cookies"];
}

export type ProxyAuthorizationDecision =
  | { readonly action: "next" }
  /** `destination` is locale-independent (`/login?returnTo=...`); the Proxy adds the prefix. */
  | { readonly action: "redirect"; readonly destination: string };

export interface LocaleProxyOptions {
  /**
   * Preliminary, cookie-presence-only check for localized routes. It only avoids rendering a
   * protected shell for signed-out visitors; pages, Server Actions, and Route Handlers still
   * enforce authorization on the server.
   */
  readonly authorize?: (request: ProxyAuthorizationRequest) => ProxyAuthorizationDecision;
  /** Extra response headers evaluated per request (for example `X-Robots-Tag`). */
  readonly responseHeaders?: () => Readonly<Record<string, string>>;
  /**
   * Headers created once per request: `request` headers are visible to rendering (Next.js reads a
   * CSP nonce from them), `response` headers are sent to the browser. Used for nonce-based CSP.
   */
  readonly scopedHeaders?: () => {
    readonly request: Readonly<Record<string, string>>;
    readonly response: Readonly<Record<string, string>>;
  };
}

export function createLocaleProxy(options: LocaleProxyOptions = {}) {
  const handleI18nRouting = createMiddleware(routing);

  function route(request: NextRequest): NextResponse {
    const { locale, pathname } = splitLocaleFromPathname(request.nextUrl.pathname);
    // Unprefixed requests are redirected to a localized URL first; authorization runs on that
    // follow-up request, so locale detection never decides access.
    if (locale !== undefined && options.authorize !== undefined) {
      const { search } = request.nextUrl;
      const decision = options.authorize({
        pathname,
        search,
        returnTo: `${request.nextUrl.pathname}${search}`,
        locale,
        cookies: request.cookies,
      });
      if (decision.action === "redirect") {
        return NextResponse.redirect(
          new URL(localizePathname(decision.destination, locale), request.url),
        );
      }
    }
    return handleI18nRouting(request);
  }

  return function proxy(request: NextRequest): NextResponse {
    // Correlation id first so scoped headers and the locale router see the same value.
    const requestId = ensureRequestIdHeader(request);
    const scoped = options.scopedHeaders?.();
    // `set` replaces any client-supplied value; next-intl forwards these request headers.
    for (const [name, value] of Object.entries(scoped?.request ?? {})) {
      request.headers.set(name, value);
    }
    const response = route(request);
    const responseHeaders = { ...scoped?.response, ...options.responseHeaders?.() };
    for (const [name, value] of Object.entries(responseHeaders)) {
      response.headers.set(name, value);
    }
    response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  };
}
