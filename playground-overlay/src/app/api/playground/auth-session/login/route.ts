import { cookies } from "next/headers";

import { playgroundAuthService } from "@/features/auth-showcase/server";
import { assertMutationMethod } from "@/lib/auth/server/csrf";
import { authErrorToResponse } from "@/lib/auth/server/route-access";

export async function GET() {
  try {
    assertMutationMethod("GET");
    return Response.json({ ok: false }, { status: 405 });
  } catch (error) {
    return authErrorToResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const rawBody: unknown = await request.json().catch(() => null);
    const returnTo =
      typeof rawBody === "object" &&
      rawBody !== null &&
      "returnTo" in rawBody &&
      typeof rawBody.returnTo === "string"
        ? rawBody.returnTo
        : "/showcase/auth";

    const result = await playgroundAuthService.login(rawBody, {
      cookies: cookieStore,
      headers: request.headers,
      method: request.method,
      returnTo,
    });

    return Response.json(result, {
      status: result.status === "authenticated" ? 200 : result.error.status,
      headers: { "cache-control": "private, no-store, max-age=0" },
    });
  } catch (error) {
    return authErrorToResponse(error);
  }
}
