// expect: clean
"use client";

import type { ServerEnv } from "@/config/env.server";

export function ClientTypeOnly({ env }: { env: ServerEnv["NODE_ENV"] }) {
  return <p>{env}</p>;
}
