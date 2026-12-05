"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircleIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { FormProvider, useForm, useFormState } from "react-hook-form";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormActions } from "@/components/shared/forms/form-actions";
import { FormErrorSummary } from "@/components/shared/forms/form-error-summary";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { handleSubmitError } from "@/lib/forms/field-errors.api";

import { projectMutations, projectQueries } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import type { Project, ProjectPayload } from "../schemas/project.schema";
import {
  emptyProjectFormValues,
  projectFieldErrorMapping,
  type ProjectFormInput,
  type ProjectFormOutput,
  projectFormSchema,
  toProjectFormValues,
  toProjectPayload,
} from "../schemas/project-form.schema";
import { ProjectAttachments } from "./project-attachments";
import { ProjectFormFields } from "./project-form-fields";

interface SubmitFailure {
  readonly message: string;
  readonly reference: string | undefined;
}

interface ProjectEditorFormProps {
  readonly title: string;
  readonly description: string;
  readonly scope: ProjectsScope;
  readonly formValues: ProjectFormInput;
  /** Edit forms follow fresh server data without overwriting fields the user changed. */
  readonly followServerValues: boolean;
  readonly ownerLabel?: string;
  readonly submitLabel: string;
  readonly save: (
    payload: ProjectPayload,
    options: { simulateFailure: boolean },
  ) => Promise<Project>;
  readonly onSaved: (project: Project) => void;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

function ProjectEditorForm({
  title,
  description,
  scope,
  formValues,
  followServerValues,
  ownerLabel,
  submitLabel,
  save,
  onSaved,
  onClose,
  children,
}: ProjectEditorFormProps) {
  const simulateId = useId();
  const form = useForm<ProjectFormInput, unknown, ProjectFormOutput>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: formValues,
    values: followServerValues ? formValues : undefined,
    resetOptions: { keepDirtyValues: true },
    mode: "onTouched",
  });
  const { isDirty, isSubmitting } = useFormState({ control: form.control });
  const unsaved = useUnsavedChanges(isDirty && !isSubmitting);
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  // While this promise is pending RHF reports `isSubmitting`, which disables the submit button, so
  // the form cannot be submitted twice. Validation failures land on the fields; anything else
  // (network, 5xx, permission) is shown once as a message with the request reference.
  const submit = async (values: ProjectFormOutput) => {
    setFailure(null);
    try {
      onSaved(await save(toProjectPayload(values), { simulateFailure }));
    } catch (error) {
      const result = handleSubmitError(error, form.setError, projectFieldErrorMapping);
      if (result.kind === "failure") {
        setFailure({ message: result.message, reference: result.reference });
      }
    }
  };

  return (
    <>
      <Sheet
        open
        onOpenChange={(open) => {
          if (!open) unsaved.confirmNavigation(onClose);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-8 px-4 pb-8">
            <FormProvider {...form}>
              <form
                noValidate
                className="flex flex-col gap-6"
                onSubmit={(event) => void form.handleSubmit(submit)(event)}
              >
                <FormErrorSummary />
                {failure ? (
                  <Alert variant="destructive">
                    <AlertCircleIcon aria-hidden="true" />
                    <AlertTitle>The project was not saved.</AlertTitle>
                    <AlertDescription>
                      {failure.message}
                      {failure.reference ? ` Reference: ${failure.reference}.` : null}
                    </AlertDescription>
                  </Alert>
                ) : null}
                <ProjectFormFields scope={scope} ownerLabel={ownerLabel} />
                <div className="flex items-center gap-2 rounded-md border border-dashed p-3">
                  <Switch
                    id={simulateId}
                    checked={simulateFailure}
                    onCheckedChange={setSimulateFailure}
                  />
                  <Label htmlFor={simulateId} className="font-normal">
                    Showcase: answer this save with a 503 server failure
                  </Label>
                </div>
                <FormActions submitLabel={submitLabel}>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => unsaved.confirmNavigation(onClose)}
                  >
                    Cancel
                  </Button>
                </FormActions>
              </form>
            </FormProvider>
            {children}
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        {...unsaved.dialogProps}
        title="Discard unsaved changes?"
        description="Your changes to this project have not been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        variant="destructive"
      />
    </>
  );
}

export function CreateProjectSheet({
  scope,
  onClose,
}: {
  readonly scope: ProjectsScope;
  readonly onClose: () => void;
}) {
  const create = useMutation(projectMutations.create(scope));
  const [initialValues] = useState(emptyProjectFormValues);

  return (
    <ProjectEditorForm
      title="New project"
      description="Validated in the browser with Zod, then again by the server."
      scope={scope}
      formValues={initialValues}
      followServerValues={false}
      submitLabel="Create project"
      save={(payload, options) => create.mutateAsync({ payload, ...options })}
      onSaved={(project) => {
        toast.success(`${project.name} was created.`);
        onClose();
      }}
      onClose={onClose}
    />
  );
}

/** Mount with `key={project.id}`: a different project is a new form, never a merged one. */
export function EditProjectSheet({
  project: listProject,
  scope,
  onClose,
}: {
  readonly project: Project;
  readonly scope: ProjectsScope;
  readonly onClose: () => void;
}) {
  const detail = useQuery({
    ...projectQueries.detail(scope, listProject.id),
    placeholderData: listProject,
  });
  const update = useMutation(projectMutations.update(scope, listProject.id));
  const project = detail.data ?? listProject;

  return (
    <ProjectEditorForm
      title={`Edit ${project.name}`}
      description="Fresh server data updates untouched fields; your edits are kept."
      scope={scope}
      formValues={toProjectFormValues(project)}
      followServerValues
      ownerLabel={project.ownerName}
      submitLabel="Save changes"
      save={(payload, options) => update.mutateAsync({ payload, ...options })}
      onSaved={(saved) => {
        toast.success(`${saved.name} was saved.`);
        onClose();
      }}
      onClose={onClose}
    >
      <ProjectAttachments project={project} scope={scope} />
    </ProjectEditorForm>
  );
}
