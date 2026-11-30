// Owner lookup for the async combobox and the client-side table. Playground only.
import { integerParam, json, problem, wait, withProjectsAccess } from "../_http";
import { searchOwners } from "../_store";

export function GET(request: Request) {
  return withProjectsAccess(request, "projects:read", async (context) => {
    const params = new URL(request.url).searchParams;
    const limit = integerParam(params.get("limit"), 8, 1, 100);
    if (limit === undefined) {
      return problem(400, { type: "https://example.com/problems/invalid-query" });
    }
    const search = (params.get("search") ?? "").slice(0, 60);
    await wait(search === "" ? 200 : 350, request.signal);
    return json({ items: searchOwners(context.tenantId, search, limit) });
  });
}
