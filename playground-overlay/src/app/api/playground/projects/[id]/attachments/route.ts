// Multipart attachment upload for the data management showcase. Playground only.
//
// The server repeats every client-side check (count, size, type by MIME and extension) because the
// browser's checks can be bypassed. Only metadata is kept; file contents are discarded. A real
// backend would also inspect the content, store it outside the web root, and scan it.
import {
  json,
  problem,
  toProjectResponse,
  validationProblem,
  wait,
  withProjectsAccess,
} from "../../_http";
import {
  addAttachments,
  ATTACHMENT_TYPES,
  findProject,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
} from "../../_store";

type RouteContext = { params: Promise<{ id: string }> };

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
}

export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params;
  return withProjectsAccess(request, "projects:write", async (context) => {
    const project = findProject(context.tenantId, id);
    if (!project) return problem(404, { type: "https://example.com/problems/not-found" });

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.startsWith("multipart/form-data")) {
      return problem(415, { type: "https://example.com/problems/unsupported-media-type" });
    }
    const form = await request.formData().catch(() => undefined);
    if (!form) return problem(400, { type: "https://example.com/problems/invalid-body" });

    const files = form.getAll("files").filter((entry): entry is File => entry instanceof File);
    const errors: string[] = [];
    if (files.length === 0) errors.push("Select at least one file.");
    if (project.attachments.length + files.length > MAX_ATTACHMENTS) {
      errors.push(`A project can have at most ${MAX_ATTACHMENTS} attachments.`);
    }
    for (const file of files) {
      const extensions = ATTACHMENT_TYPES[file.type];
      if (!extensions?.includes(extensionOf(file.name))) {
        errors.push(`${file.name.slice(0, 80)} is not an accepted file type.`);
      } else if (file.size === 0 || file.size > MAX_ATTACHMENT_BYTES) {
        errors.push(`${file.name.slice(0, 80)} must be between 1 byte and 2 MB.`);
      }
    }
    if (errors.length > 0) return validationProblem({ Files: errors });

    // No progress events exist for this request; the client shows an indeterminate state.
    await wait(1500, request.signal);
    if (request.signal.aborted) return new Response(null, { status: 499 });

    const updated = addAttachments(
      context.tenantId,
      id,
      files.map((file) => ({ name: file.name.slice(0, 120), size: file.size, type: file.type })),
    );
    return updated
      ? json(toProjectResponse(updated, context))
      : problem(404, { type: "https://example.com/problems/not-found" });
  });
}
