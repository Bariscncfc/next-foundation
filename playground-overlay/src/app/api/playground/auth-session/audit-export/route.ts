import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { authErrorToResponse, authorizeRouteHandler } from "@/lib/auth/server/route-access";

export async function POST(request: Request) {
  try {
    const session = await authorizeRouteHandler({
      request,
      policy: { permissions: ["audit:read"] },
      sessionLoader: playgroundAuthRuntime.getSession,
    });

    return Response.json(
      {
        ok: true,
        summary: `Audit export authorized on server for ${session.user.name ?? session.user.id} (${session.user.tenantId ?? "default"}).`,
      },
      {
        status: 200,
        headers: { "cache-control": "private, no-store, max-age=0" },
      },
    );
  } catch (error) {
    return authErrorToResponse(error);
  }
}
