"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { FileIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormActions } from "@/components/shared/forms/form-actions";
import { FormFileUpload } from "@/components/shared/forms/form-file-upload";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { handleSubmitError } from "@/lib/forms/field-errors.api";
import { formatFileSize } from "@/lib/forms/files";
import { fileListInput } from "@/lib/forms/validation";

import { projectMutations } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import type { Project } from "../schemas/project.schema";

const MAX_ATTACHMENTS = 5;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const ATTACHMENT_ACCEPT = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".txt",
];

// Selected files (form state, not yet sent) are kept apart from uploaded files (server data). The
// `File` objects live only in this form; they are never written to a store or the query cache.
export function ProjectAttachments({
  project,
  scope,
}: {
  readonly project: Project;
  readonly scope: ProjectsScope;
}) {
  const headingId = useId();
  const remaining = Math.max(0, MAX_ATTACHMENTS - project.attachments.length);
  const schema = useMemo(
    () =>
      z.object({
        files: fileListInput({
          minFiles: 1,
          accept: ATTACHMENT_ACCEPT,
          maxSizeBytes: MAX_ATTACHMENT_BYTES,
          maxFiles: remaining,
        }),
      }),
    [remaining],
  );
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { files: [] },
  });
  const upload = useMutation(projectMutations.uploadAttachments(scope, project.id));
  const abortRef = useRef<AbortController | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Leaving the editor cancels an upload that is still running.
  useEffect(() => () => abortRef.current?.abort(), []);

  const submit = async ({ files }: z.output<typeof schema>) => {
    setFailure(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await upload.mutateAsync({ files, signal: controller.signal });
      form.reset({ files: [] });
      toast.success(
        `${files.length === 1 ? "1 file was" : `${files.length} files were`} uploaded.`,
      );
    } catch (error) {
      if (controller.signal.aborted) {
        toast.info("Upload cancelled. Your selected files are still here.");
        return;
      }
      const result = handleSubmitError(error, form.setError, { fields: ["files"] });
      if (result.kind === "failure") setFailure(result.message);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-t pt-6">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-base font-medium">
          Attachments
        </h3>
        <p className="text-sm text-muted-foreground">
          Sent as multipart form data. The server checks type, size, and count again; browser checks
          are a convenience, not a security boundary.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-medium">Uploaded</h4>
        {project.attachments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No files uploaded yet.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {project.attachments.map((attachment) => (
              <li key={attachment.id} className="flex items-center gap-2">
                <FileIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                <span className="truncate">{attachment.name}</span>
                <span className="text-muted-foreground">{formatFileSize(attachment.size)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FormProvider {...form}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => void form.handleSubmit(submit)(event)}
        >
          <FormFileUpload
            control={form.control}
            name="files"
            label="Add files"
            description={
              remaining === 0
                ? "This project has the maximum number of attachments."
                : `PDF, PNG, JPEG, or text up to 2 MB each; ${remaining} more allowed.`
            }
            accept={ATTACHMENT_ACCEPT}
            maxSizeBytes={MAX_ATTACHMENT_BYTES}
            maxFiles={remaining}
            showPreviews
            pending={upload.isPending}
            disabled={remaining === 0}
          />
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
          <FormActions
            submitLabel="Upload selected files"
            pendingLabel="Uploading…"
            pending={upload.isPending}
            disabled={remaining === 0}
          >
            {upload.isPending ? (
              <Button type="button" variant="outline" onClick={() => abortRef.current?.abort()}>
                Cancel upload
              </Button>
            ) : null}
          </FormActions>
        </form>
      </FormProvider>
    </section>
  );
}
