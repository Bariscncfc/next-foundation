import type { ReactNode } from "react";

import { securityConfig } from "@/config/security";
import { getCspNonce } from "@/lib/security/nonce.server";

import "@/styles/globals.css";

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Reading request headers opts into dynamic rendering only when a per-request nonce is needed.
  if (securityConfig.cspMode === "nonce") await getCspNonce();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
