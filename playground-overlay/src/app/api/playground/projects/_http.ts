// Request handling shared by the playground projects Route Handlers. Playground only.
//
// Every handler authorizes on the server (session, permission, tenant) even though the UI already
// hides actions the user may not take: hiding a button is not access control.
import { z } from "zod";

import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { isAuthenticationError } from "@/lib/auth/errors";
import { authErrorToResponse, authorizeRouteHandler } from "@/lib/auth/server/route-access";
import type { Permission, PublicSession } from "@/lib/auth/types";

import {
  CATEGORIES,
  findOwner,
  isNameTaken,
  nextRequestId,
  PRIORITIES,
  type ProjectQuery,
  type ProjectRecord,
  type ProjectWrite,
  SORT_FIELDS,
  STATUSES,
  SUBCATEGORIES,
  TAGS,
} from "./_store";

const PRIVATE_HEADERS = { "cache-control": "private, no-store, max-age=0" } as const;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export interface ProjectsContext {
  readonly session: PublicSession;
  readonly tenantId: string;
  readonly can: (permission: Permission) => boolean;
}

/** Authorizes the request (CSRF origin check for writes, session, permission) and runs `handler`. */
export async function withProjectsAccess(
  request: Request,
  permission: Permission,
  handler: (context: ProjectsContext) => Promise<Response>,
): Promise<Response> {
  let session: PublicSession;
  try {
    session = await authorizeRouteHandler({
      request,
      policy: { permissions: [permission] },
      sessionLoader: playgroundAuthRuntime.getSession,
    });
  } catch (error) {
    if (isAuthenticationError(error)) return authErrorToResponse(error);
    throw error;
  }
  const permissions = new Set(session.user.permissions);
  return handler({
    session,
    tenantId: session.user.tenantId ?? "default",
    can: (candidate) => permissions.has(candidate),
  });
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE_HEADERS });
}

/** RFC 9457 Problem Details with a request id header (P6 reads `x-request-id`). */
export function problem(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ status, ...body }), {
    status,
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": "application/problem+json",
      "x-request-id": nextRequestId(),
    },
  });
}

/**
 * An ASP.NET Core `ValidationProblemDetails` response: PascalCase member paths with bracket
 * indexes (`Milestones[0].Title`), `""`/`$` for model-level errors, and a `traceId` extension.
 */
export function validationProblem(errors: Record<string, string[]>): Response {
  const requestId = nextRequestId();
  return new Response(
    JSON.stringify({
      type: "https://tools.ietf.org/html/rfc9110#section-15.5.21",
      title: "One or more validation errors occurred.",
      status: 422,
      errors,
      traceId: `00-${requestId}-01`,
    }),
    {
      status: 422,
      headers: {
        ...PRIVATE_HEADERS,
        "content-type": "application/problem+json",
        "x-request-id": requestId,
      },
    },
  );
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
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

/** The showcase can ask a handler to fail with a 503 to show network/server failure handling. */
export function simulatedFailure(request: Request): Response | undefined {
  if (request.headers.get("x-playground-simulate") !== "server-error") return undefined;
  return problem(503, {
    type: "https://example.com/problems/service-unavailable",
    code: "SERVICE_UNAVAILABLE",
  });
}

// ---- Query parameters -----------------------------------------------------------------------

function oneOf<const T extends string>(values: readonly T[], value: string | null): T | undefined {
  return values.find((candidate) => candidate === value);
}

export function integerParam(value: string | null, fallback: number, min: number, max: number) {
  if (value === null || value === "") return fallback;
  if (!/^\d{1,6}$/.test(value)) return undefined;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : undefined;
}

/** Reads list filters. Unknown sort fields or filter values are rejected, never forwarded. */
export function readProjectQuery(params: URLSearchParams): ProjectQuery | undefined {
  const statuses = params.getAll("status");
  const parsedStatuses = statuses.map((status) => oneOf(STATUSES, status));
  const priority = params.get("priority");
  const confidential = params.get("confidential");
  const startFrom = params.get("startFrom");
  const startTo = params.get("startTo");
  const sortBy = oneOf(SORT_FIELDS, params.get("sortBy") ?? "updatedAt");
  const sortDirection = oneOf(["asc", "desc"], params.get("sortDirection") ?? "desc");

  if (parsedStatuses.some((status) => status === undefined)) return undefined;
  if (priority !== null && oneOf(PRIORITIES, priority) === undefined) return undefined;
  if (confidential !== null && confidential !== "true" && confidential !== "false")
    return undefined;
  if (startFrom !== null && !DATE_ONLY.test(startFrom)) return undefined;
  if (startTo !== null && !DATE_ONLY.test(startTo)) return undefined;
  if (sortBy === undefined || sortDirection === undefined) return undefined;

  return {
    search: (params.get("search") ?? "").slice(0, 100),
    statuses: parsedStatuses.filter((status) => status !== undefined),
    priority: oneOf(PRIORITIES, priority),
    confidential: confidential === null ? undefined : confidential === "true",
    startFrom: startFrom ?? undefined,
    startTo: startTo ?? undefined,
    sortBy,
    sortDirection,
  };
}

// ---- Write payloads -------------------------------------------------------------------------

const projectWriteSchema = z.object({
  name: z.string().trim().min(3).max(80),
  status: z.enum(STATUSES).exclude(["archived"]),
  priority: z.enum(PRIORITIES),
  category: z.enum(CATEGORIES),
  subcategory: z.string().max(40),
  ownerId: z.string().regex(/^own_\d{2}$/),
  budget: z.number().min(0).max(10_000_000).nullable(),
  headcount: z.number().int().min(1).max(500),
  startDate: z.string().regex(DATE_ONLY),
  endDate: z.string().regex(DATE_ONLY),
  tags: z.array(z.enum(TAGS)).max(4),
  confidential: z.boolean(),
  confidentialReason: z.string().trim().max(200).nullable(),
  milestones: z
    .array(
      z.object({
        id: z.string().max(40).optional(),
        title: z.string().trim().min(1).max(80),
        dueDate: z.string().regex(DATE_ONLY),
      }),
    )
    .max(6),
});

function toDotNetPath(path: readonly PropertyKey[]): string {
  let result = "";
  for (const segment of path) {
    if (typeof segment === "number") {
      result += `[${segment}]`;
    } else {
      const name = String(segment);
      const pascal = name.charAt(0).toUpperCase() + name.slice(1);
      result += result === "" ? pascal : `.${pascal}`;
    }
  }
  return result;
}

export type WriteResult =
  | { readonly ok: true; readonly value: ProjectWrite }
  | { readonly ok: false; readonly response: Response };

/**
 * Validates a create/update body. Structural checks mirror the client schema (the server never
 * trusts the client); business rules (unique names, tenant-owned owners, approval limits) exist
 * only here, so their errors arrive as backend field errors.
 */
export function validateProjectWrite(
  body: unknown,
  tenantId: string,
  exceptId?: string,
): WriteResult {
  const parsed = projectWriteSchema.safeParse(body);
  if (!parsed.success) {
    const errors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = toDotNetPath(issue.path);
      errors[key] = [...(errors[key] ?? []), "The value is not valid."];
    }
    return { ok: false, response: validationProblem(errors) };
  }

  const input = parsed.data;
  const errors: Record<string, string[]> = {};
  const add = (key: string, message: string) => {
    errors[key] = [...(errors[key] ?? []), message];
  };

  if (isNameTaken(tenantId, input.name, exceptId)) {
    add("Name", `A project named "${input.name}" already exists.`);
  }
  if (!SUBCATEGORIES[input.category].some((subcategory) => subcategory === input.subcategory)) {
    add("Subcategory", "Choose a subcategory of the selected category.");
  }
  if (findOwner(tenantId, input.ownerId) === undefined) {
    add("OwnerId", "Choose an owner from your organization.");
  }
  if (input.budget !== null && input.budget > 250_000) {
    add("Budget", "Budgets above 250,000 need finance approval.");
  }
  if (input.endDate < input.startDate) {
    add("EndDate", "The end date must be on or after the start date.");
  }
  if (input.confidential && !input.confidentialReason) {
    add("ConfidentialReason", "Explain why the project is confidential.");
  }
  const seenTitles = new Set<string>();
  input.milestones.forEach((milestone, index) => {
    const title = milestone.title.toLowerCase();
    if (seenTitles.has(title))
      add(`Milestones[${index}].Title`, "Milestone titles must be unique.");
    seenTitles.add(title);
  });
  if (/legacy/i.test(input.name)) {
    // A member the form does not have: the client shows it as a form-level message.
    add("CostCenter", "Legacy projects need a cost center assigned by finance.");
  }
  if (input.tags.includes("compliance") && !input.confidential) {
    add("$", "Compliance projects must be marked confidential.");
  }

  if (Object.keys(errors).length > 0) return { ok: false, response: validationProblem(errors) };

  return {
    ok: true,
    value: {
      ...input,
      confidentialReason: input.confidential ? (input.confidentialReason ?? null) : null,
      milestones: input.milestones.map((milestone, index) => ({
        id: milestone.id ?? `ms_new_${Date.now()}_${index}`,
        title: milestone.title,
        dueDate: milestone.dueDate,
      })),
    },
  };
}

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => undefined);
}

// ---- Responses ------------------------------------------------------------------------------

/** The client representation: owner name resolved and per-row capabilities from the server. */
export function toProjectResponse(project: ProjectRecord, context: ProjectsContext) {
  const { tenantId: _tenantId, ...rest } = project;
  return {
    ...rest,
    ownerName: findOwner(project.tenantId, project.ownerId)?.name ?? "Unknown owner",
    capabilities: {
      canEdit: context.can("projects:write") && project.status !== "archived",
      canDelete: context.can("projects:delete"),
    },
  };
}
