// Bulk archive for the data management showcase. Playground only.
// Accepts at most 50 well-formed ids; ids outside the caller's tenant are skipped, never revealed.
import { z } from "zod";

import { json, problem, readJson, wait, withProjectsAccess } from "../_http";
import { archiveProjects } from "../_store";

const bodySchema = z.object({
  ids: z
    .array(z.string().regex(/^prj_\d{3,6}$/))
    .min(1)
    .max(50),
});

export function POST(request: Request) {
  return withProjectsAccess(request, "projects:write", async (context) => {
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) {
      return problem(400, { type: "https://example.com/problems/invalid-body" });
    }
    await wait(700, request.signal);
    return json(archiveProjects(context.tenantId, [...new Set(parsed.data.ids)]));
  });
}
