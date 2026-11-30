// Project detail, update, and delete for the data management showcase. Playground only.
import {
  json,
  problem,
  readJson,
  simulatedFailure,
  toProjectResponse,
  validateProjectWrite,
  wait,
  withProjectsAccess,
} from "../_http";
import { deleteProject, findProject, updateProject } from "../_store";

type RouteContext = { params: Promise<{ id: string }> };

const notFound = () => problem(404, { type: "https://example.com/problems/not-found" });

export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return withProjectsAccess(request, "projects:read", async (context) => {
    await wait(300, request.signal);
    const project = findProject(context.tenantId, id);
    return project ? json(toProjectResponse(project, context)) : notFound();
  });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return withProjectsAccess(request, "projects:write", async (context) => {
    const existing = findProject(context.tenantId, id);
    if (!existing) return notFound();
    if (existing.status === "archived") {
      return problem(409, { type: "https://example.com/problems/archived", code: "ARCHIVED" });
    }
    const failure = simulatedFailure(request);
    if (failure) return failure;

    const result = validateProjectWrite(await readJson(request), context.tenantId, id);
    await wait(600, request.signal);
    if (!result.ok) return result.response;

    const project = updateProject(context.tenantId, id, result.value);
    return project ? json(toProjectResponse(project, context)) : notFound();
  });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return withProjectsAccess(request, "projects:delete", async (context) => {
    await wait(500, request.signal);
    return deleteProject(context.tenantId, id) ? new Response(null, { status: 204 }) : notFound();
  });
}
