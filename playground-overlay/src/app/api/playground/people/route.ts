// Page-based list and create for the state management showcase. Playground only.
import {
  addPerson,
  integerParam,
  MAX_PEOPLE,
  problem,
  queryPeople,
  readJsonRecord,
  readPeopleQuery,
  ROLES,
  wait,
} from "./_store";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = readPeopleQuery(params);
  const page = integerParam(params.get("page"), 1, 1, 10_000);
  const pageSize = integerParam(params.get("pageSize"), 5, 1, 20);
  if (query === undefined || page === undefined || pageSize === undefined) {
    return problem(400, { type: "https://example.com/problems/invalid-query" });
  }

  await wait(350, request.signal);
  const matches = queryPeople(query);
  const start = (page - 1) * pageSize;
  return Response.json({
    items: matches.slice(start, start + pageSize),
    page,
    pageSize,
    totalItems: matches.length,
    totalPages: Math.max(1, Math.ceil(matches.length / pageSize)),
  });
}

export async function POST(request: Request) {
  const record = await readJsonRecord(request);
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const role = ROLES.find((candidate) => candidate === record.role) ?? "member";
  if (name === "" || name.length > 60) {
    return problem(422, {
      type: "https://example.com/problems/validation",
      code: "VALIDATION_FAILED",
      errors: [{ field: "name", message: "Enter a name between 1 and 60 characters." }],
    });
  }

  await wait(450, request.signal);
  const person = addPerson(name, role);
  if (person === undefined) {
    return problem(409, {
      type: "https://example.com/problems/limit-reached",
      code: `LIMIT_${MAX_PEOPLE}`,
    });
  }
  return Response.json(person, { status: 201 });
}
