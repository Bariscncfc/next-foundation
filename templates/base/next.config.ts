import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { securityConfig } from "./src/config/security";
import { buildSecurityHeaders } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Security headers for every response, including static files and prerendered pages. In `nonce`
  // CSP mode the policy itself comes from the Proxy (src/proxy.ts). See src/config/security.ts.
  headers() {
    return Promise.resolve([{ source: "/:path*", headers: buildSecurityHeaders(securityConfig) }]);
  },
};

// Registers src/i18n/request.ts as the request configuration for `next-intl/server`.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
