// Playground-only fixtures for the networking showcase (/showcase/networking). These routes are
// materialized into apps/playground only and are never part of generated applications.
//
// Scenarios: items, empty, validation, server-error, slow, flaky, invalid-shape.
// `flaky?key=<id>&failures=<n>` answers 503 n times per key, then 200.

const flakyCounters = new Map<string, number>();
const MAX_TRACKED_KEYS = 100;

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

async function handle(request: Request, scenario: string): Promise<Response> {
  const url = new URL(request.url);

  switch (scenario) {
    case "items": {
      await wait(400, request.signal);
      return Response.json({
        items: [
          { id: 1, name: "Ada Lovelace" },
          { id: 2, name: "Grace Hopper" },
          { id: 3, name: "Katherine Johnson" },
        ],
        page: 1,
        pageSize: 3,
        totalItems: 3,
      });
    }
    case "empty":
      return new Response(null, { status: 204 });
    case "validation":
      return new Response(
        JSON.stringify({
          type: "https://example.com/problems/validation",
          title: "Your request is invalid",
          status: 422,
          detail: "Internal detail that clients must not display",
          code: "VALIDATION_FAILED",
          errors: [
            { field: "email", message: "Enter a valid email address." },
            { field: "name", message: "Name is required." },
          ],
        }),
        { status: 422, headers: { "content-type": "application/problem+json" } },
      );
    case "server-error":
      return new Response("<pre>TypeError: db password=hunter2 at /srv/app.js:42</pre>", {
        status: 500,
        headers: { "content-type": "text/html", "x-request-id": "demo-req-500" },
      });
    case "slow":
      await wait(10_000, request.signal);
      return Response.json({ finished: true });
    case "flaky": {
      const key = (url.searchParams.get("key") ?? "default").slice(0, 64);
      const failures = Math.min(Number(url.searchParams.get("failures") ?? 2) || 0, 5);
      if (flakyCounters.size >= MAX_TRACKED_KEYS) flakyCounters.clear();
      const calls = (flakyCounters.get(key) ?? 0) + 1;
      flakyCounters.set(key, calls);
      if (calls <= failures) {
        return new Response(JSON.stringify({ error: "temporarily unavailable" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      }
      flakyCounters.delete(key);
      return Response.json({ recoveredAfterCalls: calls });
    }
    case "invalid-shape":
      return Response.json({ items: "this is not a list", page: "one" });
    default:
      return new Response(null, { status: 404 });
  }
}

type RouteContext = { params: Promise<{ scenario: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  return handle(request, (await params).scenario);
}

export async function POST(request: Request, { params }: RouteContext) {
  return handle(request, (await params).scenario);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  return handle(request, (await params).scenario);
}
