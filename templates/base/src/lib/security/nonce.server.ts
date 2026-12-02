import "server-only";

import { headers } from "next/headers";

import { CSP_NONCE_HEADER, isValidNonce } from "./csp";

/**
 * The nonce the Proxy generated for this request (`nonce` CSP mode only). Reading request headers
 * makes the route dynamic, so call it only when `securityConfig.cspMode === "nonce"`.
 */
export async function getCspNonce(): Promise<string | undefined> {
  const nonce = (await headers()).get(CSP_NONCE_HEADER);
  return isValidNonce(nonce) ? nonce : undefined;
}
