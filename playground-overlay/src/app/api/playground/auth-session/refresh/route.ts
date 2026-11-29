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
    const session = await playgroundAuthService.refresh({
      cookies: cookieStore,
      headers: request.headers,
      method: request.method,
    });

    return Response.json(
      { session },
      {
        status: 200,
        headers: { "cache-control": "private, no-store, max-age=0" },
      },
    );
  } catch (error) {
    return authErrorToResponse(error);
  }
}
