import { fixtureBackendFetch } from "@/features/auth-showcase/server";

export async function GET(request: Request) {
  const upstream = await fixtureBackendFetch(
    "https://auth-fixture.playground.local/v1/announcements",
    { method: "GET", signal: request.signal },
  );
  const body: unknown = await upstream.json();
  return Response.json(body, {
    status: upstream.status,
    headers: { "cache-control": "no-store" },
  });
}
