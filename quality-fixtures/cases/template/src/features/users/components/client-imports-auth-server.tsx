// expect: local/no-server-imports-in-client
"use client";

import { getSession } from "@/lib/auth/server/session";

export async function BrokenClientSessionReader() {
  return getSession();
}
