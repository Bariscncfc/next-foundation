import { NextResponse } from "next/server";

/**
 * Liveness/readiness probe for containers and load balancers.
 *
 * Returns only a fixed status payload—no environment values, versions, hostnames, or dependency
 * details. Keep this route free of `env.server` and other modules that can fail when optional
 * secrets are unset so probes stay green during deploys that inject runtime config separately.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BODY = { status: "ok" } as const;

export function GET(): NextResponse {
  return NextResponse.json(BODY, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
