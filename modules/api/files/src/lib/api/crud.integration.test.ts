import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { isApiError } from "@/lib/api/errors";
import { createHttpClient } from "@/lib/api/http-client";
import { resetProjectFixtures } from "@/test/msw/data";
import { API_BASE } from "@/test/msw/handlers";

const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["active", "archived"]),
});

const listSchema = z.object({
  items: z.array(projectSchema),
  total: z.number(),
});

describe("HTTP client CRUD with MSW", () => {
  afterEach(() => {
    resetProjectFixtures();
  });

  const api = createHttpClient({ baseUrl: API_BASE });

  it("lists, creates, updates, and deletes through the real client path", async () => {
    const listed = await api.get("/projects", { schema: listSchema });
    expect(listed.total).toBe(2);

    const created = await api.post("/projects", {
      json: { name: "Gamma" },
      schema: projectSchema,
    });
    expect(created.name).toBe("Gamma");

    const updated = await api.patch(`/projects/${created.id}`, {
      json: { status: "archived" },
      schema: projectSchema,
    });
    expect(updated.status).toBe("archived");

    await api.delete(`/projects/${created.id}`);
    await expect(api.get(`/projects/${created.id}`, { schema: projectSchema })).rejects.toSatisfy(
      (error: unknown) => isApiError(error) && error.status === 404,
    );
  });

  it("normalizes validation and server failures", async () => {
    await expect(api.post("/projects", { json: { name: "" } })).rejects.toSatisfy(
      (error: unknown) => isApiError(error) && error.status === 422,
    );

    await expect(api.get("/boom")).rejects.toSatisfy(
      (error: unknown) =>
        isApiError(error) && error.status === 500 && error.requestId === "req_test_500",
    );
  });
});
