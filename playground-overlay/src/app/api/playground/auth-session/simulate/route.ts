import {
  expireActiveAccessTokensInFixture,
  expireAllSessionsInFixture,
  getFixtureDiagnostics,
  setFixtureOutageMode,
} from "@/features/auth-showcase/server";
import { verifyCsrfRequest } from "@/lib/auth/server/csrf";
import { authErrorToResponse } from "@/lib/auth/server/route-access";

export async function POST(request: Request) {
  try {
    verifyCsrfRequest({
      method: request.method,
      headers: request.headers,
    });

    const body: unknown = await request.json().catch(() => ({}));
    const scenario =
      typeof body === "object" && body !== null && "scenario" in body ? String(body.scenario) : "";

    if (scenario === "expire-access") {
      const count = expireActiveAccessTokensInFixture();
      return Response.json({
        ok: true,
        message: `Fast-forwarded access-token expiry for ${count} active backend session(s). Refresh token remains valid.`,
        diagnostics: getFixtureDiagnostics(),
      });
    }

    if (scenario === "expire-session") {
      const count = expireAllSessionsInFixture();
      return Response.json({
        ok: true,
        message: `Expired ${count} backend session(s) completely (both access and refresh credentials).`,
        diagnostics: getFixtureDiagnostics(),
      });
    }

    if (scenario === "outage-on") {
      setFixtureOutageMode(true);
      return Response.json({
        ok: true,
        message: "Simulated temporary 503 authentication backend outage enabled.",
        diagnostics: getFixtureDiagnostics(),
      });
    }

    if (scenario === "outage-off") {
      setFixtureOutageMode(false);
      return Response.json({
        ok: true,
        message: "Authentication backend outage cleared.",
        diagnostics: getFixtureDiagnostics(),
      });
    }

    return Response.json({ ok: false, message: "Unknown scenario." }, { status: 400 });
  } catch (error) {
    return authErrorToResponse(error);
  }
}
