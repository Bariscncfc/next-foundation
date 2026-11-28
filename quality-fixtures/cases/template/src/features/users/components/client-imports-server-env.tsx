// expect: local/no-server-imports-in-client
"use client";

import { serverEnv } from "@/config/env.server";

export function ServerValue() {
  return <p>{serverEnv.NODE_ENV}</p>;
}
