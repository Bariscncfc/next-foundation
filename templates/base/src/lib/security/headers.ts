// HTTP security headers. `buildSecurityHeaders` returns the headers `next.config.ts` sends on every
// response; in `nonce` mode the Content Security Policy is left to the Proxy, which builds it per
// request with `buildNonceCspHeaders`.
import type { SecurityConfig } from "../../config/security";
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  CSP_REPORT_GROUP,
  cspHeaderName,
} from "./csp";

export interface HeaderEntry {
  readonly key: string;
  readonly value: string;
}

/** Powerful features this application does not use. Allow one per origin when a feature needs it. */
export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "browsing-topics=()",
  "camera=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "payment=()",
  "usb=()",
].join(", ");

export function hstsValue(config: SecurityConfig): string {
  const { maxAgeSeconds, includeSubDomains, preload } = config.hsts;
  return [
    `max-age=${maxAgeSeconds}`,
    ...(includeSubDomains ? ["includeSubDomains"] : []),
    ...(preload ? ["preload"] : []),
  ].join("; ");
}

export function buildSecurityHeaders(config: SecurityConfig): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    // Legacy fallback for `frame-ancestors 'none'` (browsers without CSP level 2).
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (config.cspMode === "static") {
    headers.push({ key: cspHeaderName(config), value: buildContentSecurityPolicy({ config }) });
  }
  if (config.reportUri !== undefined) {
    headers.push({
      key: "Reporting-Endpoints",
      value: `${CSP_REPORT_GROUP}="${config.reportUri}"`,
    });
  }
  // Browsers ignore HSTS on plain HTTP, but a production build served locally over HTTPS would pin
  // `localhost`; send it only for an https deployment URL.
  if (config.https) {
    headers.push({ key: "Strict-Transport-Security", value: hstsValue(config) });
  }
  return headers;
}

export interface ScopedHeaders {
  /** Visible to rendering: Next.js reads the nonce from the request's CSP header. */
  readonly request: Readonly<Record<string, string>>;
  /** Sent to the browser. */
  readonly response: Readonly<Record<string, string>>;
}

/** Per-request policy for `nonce` mode. */
export function buildNonceCspHeaders(config: SecurityConfig, nonce: string): ScopedHeaders {
  const name = cspHeaderName(config);
  const policy = buildContentSecurityPolicy({ config, nonce });
  return {
    request: { [name]: policy, [CSP_NONCE_HEADER]: nonce },
    response: { [name]: policy },
  };
}
