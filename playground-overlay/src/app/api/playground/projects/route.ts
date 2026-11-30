// Server-paginated project list and create for the data management showcase. Playground only.
import {
  integerParam,
  json,
  problem,
  readJson,
  readProjectQuery,
  simulatedFailure,
  toProjectResponse,
  validateProjectWrite,
  wait,
  withProjectsAccess,
} from "./_http";
import { createProject, MAX_PROJECTS_PER_TENANT, queryProjects } from "./_store";

const PAGE_SIZES = [10, 20, 50];

export function GET(request: Request) {
  return withProjectsAccess(request, "projects:read", async (context) => {
    const params = new URL(request.url).searchParams;
    const query = readProjectQuery(params);
    const page = integerParam(params.get("page"), 1, 1, 100_000);
    const pageSize = integerParam(params.get("pageSize"), 10, 1, 50);
    if (query === undefined || page === undefined || pageSize === undefined) {
      return problem(400, { type: "https://example.com/problems/invalid-query" });
    }
    if (!PAGE_SIZES.includes(pageSize)) {
      return problem(400, { type: "https://example.com/problems/invalid-page-size" });
    }

    await wait(400, request.signal);
    const failure = simulatedFailure(request);
    if (failure) return failure;

    const matches = queryProjects(context.tenantId, query);
    const start = (page - 1) * pageSize;
    return json({
      items: matches
        .slice(start, start + pageSize)
        .map((project) => toProjectResponse(project, context)),
      page,
      pageSize,
      totalItems: matches.length,
      totalPages: Math.ceil(matches.length / pageSize),
    });
  });
}

export function POST(request: Request) {
  return withProjectsAccess(request, "projects:write", async (context) => {
    const failure = simulatedFailure(request);
    if (failure) return failure;

    const result = validateProjectWrite(await readJson(request), context.tenantId);
    await wait(600, request.signal);
    if (!result.ok) return result.response;

    const project = createProject(context.tenantId, result.value);
    if (project === undefined) {
      return problem(409, {
        type: "https://example.com/problems/limit-reached",
        code: `LIMIT_${MAX_PROJECTS_PER_TENANT}`,
      });
    }
    return json(toProjectResponse(project, context), 201);
  });
}
