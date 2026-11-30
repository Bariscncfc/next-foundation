// Cursor-paginated project list (no total count) for the data management showcase. Playground only.
import { integerParam, json, problem, toProjectResponse, wait, withProjectsAccess } from "../_http";
import { listTenantProjectsByName } from "../_store";

export function GET(request: Request) {
  return withProjectsAccess(request, "projects:read", async (context) => {
    const params = new URL(request.url).searchParams;
    const cursor = params.get("cursor");
    const limit = integerParam(params.get("limit"), 8, 1, 20);
    if (limit === undefined || (cursor !== null && !/^o\d{1,5}$/.test(cursor))) {
      return problem(400, { type: "https://example.com/problems/invalid-query" });
    }

    await wait(350, request.signal);
    const offset = cursor === null ? 0 : Number(cursor.slice(1));
    const all = listTenantProjectsByName(context.tenantId);
    const items = all.slice(offset, offset + limit);
    const nextOffset = offset + items.length;
    return json({
      items: items.map((project) => toProjectResponse(project, context)),
      nextCursor: nextOffset < all.length ? `o${nextOffset}` : null,
    });
  });
}
