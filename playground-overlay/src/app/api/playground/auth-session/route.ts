import { cookies } from "next/headers";

import { playgroundAuthService } from "@/features/auth-showcase/server";
import { authErrorToResponse } from "@/lib/auth/server/route-access";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const resolution = await playgroundAuthService.resolveSessionFromCookies(cookieStore);
    if (resolution.status === "authenticated") {
      return Response.json(
        { session: resolution.session },
        { headers: { "cache-control": "private, no-store, max-age=0" } },
      );
    }
    if (resolution.status === "unavailable") {
      return authErrorToResponse(resolution.error);
    }
    return Response.json(
      { session: null },
      {
        status: 401,
        headers: { "cache-control": "private, no-store, max-age=0" },
      },
    );
  } catch (error) {
    return authErrorToResponse(error);
  }
}
