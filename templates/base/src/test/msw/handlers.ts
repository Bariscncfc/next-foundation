import { http, HttpResponse } from "msw";

import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject,
} from "@/test/msw/data";

/** Deterministic API surface used by integration tests. Absolute URLs keep MSW + jsdom aligned. */
export const API_ORIGIN = "http://127.0.0.1";
export const API_BASE = `${API_ORIGIN}/api`;

export const handlers = [
  http.get(`${API_BASE}/projects`, () => {
    return HttpResponse.json({ items: listProjects(), total: listProjects().length });
  }),

  http.get(`${API_BASE}/projects/:id`, ({ params }) => {
    const project = getProject(String(params.id));
    if (!project) {
      return HttpResponse.json(
        {
          type: "https://httpstatuses.com/404",
          title: "Not Found",
          status: 404,
          detail: "Project not found.",
        },
        { status: 404 },
      );
    }
    return HttpResponse.json(project);
  }),

  http.post(`${API_BASE}/projects`, async ({ request }) => {
    const body = (await request.json()) as { readonly name?: unknown };
    if (typeof body.name !== "string" || body.name.trim() === "") {
      return HttpResponse.json(
        {
          type: "https://httpstatuses.com/422",
          title: "Validation Error",
          status: 422,
          errors: { name: ["Name is required."] },
        },
        { status: 422 },
      );
    }
    return HttpResponse.json(createProject({ name: body.name.trim() }), { status: 201 });
  }),

  http.patch(`${API_BASE}/projects/:id`, async ({ params, request }) => {
    const body = (await request.json()) as Partial<{ name: string; status: "active" | "archived" }>;
    const updated = updateProject(String(params.id), body);
    if (!updated) {
      return HttpResponse.json(
        {
          type: "https://httpstatuses.com/404",
          title: "Not Found",
          status: 404,
          detail: "Project not found.",
        },
        { status: 404 },
      );
    }
    return HttpResponse.json(updated);
  }),

  http.delete(`${API_BASE}/projects/:id`, ({ params }) => {
    if (!deleteProject(String(params.id))) {
      return HttpResponse.json(
        {
          type: "https://httpstatuses.com/404",
          title: "Not Found",
          status: 404,
          detail: "Project not found.",
        },
        { status: 404 },
      );
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API_BASE}/boom`, () => {
    return HttpResponse.json(
      {
        type: "https://httpstatuses.com/500",
        title: "Internal Server Error",
        status: 500,
        detail: "Simulated failure.",
        requestId: "req_test_500",
      },
      { status: 500 },
    );
  }),
];
