// Cursor-based list for the state management showcase. Playground only.
// The cursor is opaque to clients; here it is the offset of the next item.
import { integerParam, problem, queryPeople, readPeopleQuery, wait } from "../_store";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = readPeopleQuery(params);
  const offset = integerParam(params.get("cursor"), 0, 0, 100_000);
  const limit = integerParam(params.get("limit"), 5, 1, 20);
  if (query === undefined || offset === undefined || limit === undefined) {
    return problem(400, { type: "https://example.com/problems/invalid-query" });
  }

  await wait(350, request.signal);
  const matches = queryPeople(query);
  const end = offset + limit;
  return Response.json({
    items: matches.slice(offset, end),
    nextCursor: end < matches.length ? String(end) : null,
  });
}
