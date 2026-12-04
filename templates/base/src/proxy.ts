import { type NextRequest, NextResponse } from "next/server";

import { securityConfig } from "@/config/security";
import { createNonce, CSP_NONCE_HEADER } from "@/lib/security/csp";
import { buildNonceCspHeaders } from "@/lib/security/headers";

export default function proxy(request: NextRequest) {
  // Only trust the policy and nonce we supply to the renderer.
  const headers = new Headers(request.headers);
  headers.delete("content-security-policy");
  headers.delete("content-security-policy-report-only");
  headers.delete(CSP_NONCE_HEADER);

  // In static mode next.config.ts sends the policy on every response.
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
