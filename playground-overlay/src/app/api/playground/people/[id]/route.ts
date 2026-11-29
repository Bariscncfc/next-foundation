// Detail, rename, and delete for the state management showcase. Playground only.
// Renaming a person to a name that contains "fail" answers 500, to demonstrate optimistic rollback.
import { findPerson, problem, readJsonRecord, removePerson, renamePerson, wait } from "../_store";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => problem(404, { type: "https://example.com/problems/not-found" });

export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  await wait(250, request.signal);
  const person = findPerson(id);
  return person ? Response.json(person) : notFound();
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const record = await readJsonRecord(request);
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (name === "" || name.length > 60) {
    return problem(422, {
      type: "https://example.com/problems/validation",
      code: "VALIDATION_FAILED",
      errors: [{ field: "name", message: "Enter a name between 1 and 60 characters." }],
    });
  }

  await wait(900, request.signal);
  if (name.toLowerCase().includes("fail")) {
    return problem(500, { type: "https://example.com/problems/demo-failure" });
  }
  const person = renamePerson(id, name);
  return person ? Response.json(person) : notFound();
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  await wait(500, request.signal);
  return removePerson(id) ? new Response(null, { status: 204 }) : notFound();
}
