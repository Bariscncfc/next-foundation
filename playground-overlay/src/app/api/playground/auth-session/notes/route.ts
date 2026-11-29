import { playgroundMutableApi } from "@/features/auth-showcase/server";
import { isHttpError } from "@/lib/api/errors";
import { AuthenticationError } from "@/lib/auth/errors";
import { authErrorToResponse } from "@/lib/auth/server/route-access";

export async function GET(request: Request) {
  try {
    const data = await playgroundMutableApi.get<unknown>("/private-notes", {
      signal: request.signal,
    });
    return Response.json(data, {
      status: 200,
      headers: { "cache-control": "private, no-store, max-age=0" },
    });
  } catch (error) {
    if (isHttpError(error) && error.status === 401) {
      return authErrorToResponse(new AuthenticationError({ kind: "unauthenticated" }));
    }
    return authErrorToResponse(error);
  }
}
