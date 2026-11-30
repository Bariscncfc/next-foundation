"use client";

import { useQuery } from "@tanstack/react-query";
import { PlusIcon, TrashIcon } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useFormContext, useFormState, useWatch } from "react-hook-form";

import { FormCheckbox } from "@/components/shared/forms/form-checkbox";
import { FormCombobox } from "@/components/shared/forms/form-combobox";
import { FormDatePicker } from "@/components/shared/forms/form-date-picker";
import { FormDateRangePicker } from "@/components/shared/forms/form-date-range-picker";
import { FormInput } from "@/components/shared/forms/form-input";
import { FormMultiSelect } from "@/components/shared/forms/form-multi-select";
import { FormNumberInput } from "@/components/shared/forms/form-number-input";
import { FormRadioGroup } from "@/components/shared/forms/form-radio-group";
import { FormSelect } from "@/components/shared/forms/form-select";
import { FormTextarea } from "@/components/shared/forms/form-textarea";
import { Button } from "@/components/ui/button";
import { FieldError, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { firstErrorMessage } from "@/lib/forms/field-errors";

import { projectQueries } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import {
  CATEGORY_LABELS,
  EDITABLE_PROJECT_STATUSES,
  PRIORITY_LABELS,
  PROJECT_CATEGORIES,
  PROJECT_PRIORITIES,
  PROJECT_SUBCATEGORIES,
  PROJECT_TAGS,
  STATUS_LABELS,
  subcategoryLabel,
  TAG_LABELS,
} from "../schemas/project.schema";
import {
  MAX_MILESTONES,
  type ProjectFormInput,
  type ProjectFormOutput,
} from "../schemas/project-form.schema";

const statusOptions = EDITABLE_PROJECT_STATUSES.map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));
const priorityOptions = PROJECT_PRIORITIES.map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
}));
const categoryOptions = PROJECT_CATEGORIES.map((value) => ({
  value,
  label: CATEGORY_LABELS[value],
}));
const tagOptions = PROJECT_TAGS.map((value) => ({ value, label: TAG_LABELS[value] }));

function useProjectForm() {
  return useFormContext<ProjectFormInput, unknown, ProjectFormOutput>();
}

export function ProjectFormFields({
  scope,
  ownerLabel,
}: {
  readonly scope: ProjectsScope;
  /** Display name of the current owner, shown before the owner options load. */
  readonly ownerLabel?: string;
}) {
  return (
    <FieldGroup>
      <BasicsSection />
      <ClassificationSection />
      <OwnershipSection scope={scope} ownerLabel={ownerLabel} />
      <ScheduleSection />
      <VisibilitySection />
    </FieldGroup>
  );
}

function BasicsSection() {
  const { control } = useProjectForm();
  return (
    <FieldSet>
      <FieldLegend>Basics</FieldLegend>
      <FieldGroup className="gap-5">
        <FormInput
          control={control}
          name="name"
          label="Name"
          required
          autoComplete="off"
          description={'Try "Apollo Portal" (taken), or a name containing "legacy".'}
        />
        <FormSelect
          control={control}
          name="status"
          label="Status"
          required
          options={statusOptions}
        />
        <FormRadioGroup
          control={control}
          name="priority"
          label="Priority"
          required
          options={priorityOptions}
          orientation="horizontal"
        />
      </FieldGroup>
    </FieldSet>
  );
}

// Dependent selects: the subcategory options come from the selected category, and changing the
// category clears a subcategory that no longer belongs to it.
function ClassificationSection() {
  const { control, getValues, setValue } = useProjectForm();
  const category = useWatch({ control, name: "category" });
  const selectedCategory = PROJECT_CATEGORIES.find((candidate) => candidate === category);
  const subcategories: readonly string[] =
    selectedCategory === undefined ? [] : PROJECT_SUBCATEGORIES[selectedCategory];

  return (
    <FieldSet>
      <FieldLegend>Classification</FieldLegend>
      <FieldGroup className="gap-5 sm:grid sm:grid-cols-2">
        <FormSelect
          control={control}
          name="category"
          label="Category"
          required
          options={categoryOptions}
          onValueChange={(next) => {
            const current = getValues("subcategory");
            const allowed: readonly string[] = next === "" ? [] : PROJECT_SUBCATEGORIES[next];
            if (current !== "" && !allowed.includes(current)) {
              setValue("subcategory", "", { shouldDirty: true });
            }
          }}
        />
        <FormSelect
          control={control}
          name="subcategory"
          label="Subcategory"
          required
          disabled={subcategories.length === 0}
          placeholder={
            subcategories.length === 0 ? "Choose a category first" : "Select a subcategory"
          }
          options={subcategories.map((value) => ({ value, label: subcategoryLabel(value) }))}
        />
      </FieldGroup>
    </FieldSet>
  );
}

// Async options: the combobox reports the (debounced) search text, and a TanStack Query keyed by
// it supplies the options. The form field never fetches by itself.
function OwnershipSection({
  scope,
  ownerLabel,
}: {
  readonly scope: ProjectsScope;
  readonly ownerLabel?: string;
}) {
  const { control } = useProjectForm();
  const [ownerSearch, setOwnerSearch] = useState("");
  const owners = useQuery(projectQueries.owners(scope, ownerSearch));

  return (
    <FieldSet>
      <FieldLegend>Ownership and budget</FieldLegend>
      <FieldGroup className="gap-5">
        <FormCombobox
          control={control}
          name="ownerId"
          label="Owner"
          required
          placeholder="Select an owner"
          searchPlaceholder="Search people…"
          options={(owners.data?.items ?? []).map((owner) => ({
            value: owner.id,
            label: owner.name,
            description: owner.department,
          }))}
          loading={owners.isFetching}
          emptyLabel={owners.isError ? "Owners could not be loaded." : "No matching people"}
          onSearchChange={setOwnerSearch}
          valueLabel={ownerLabel}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <FormNumberInput
            control={control}
            name="budget"
            label="Budget (USD)"
            placeholder="Optional"
            description="Leave empty for no budget. Above 250,000 the server asks for approval."
          />
          <FormNumberInput
            control={control}
            name="headcount"
            label="Headcount"
            required
            integer
            description="Whole number from 1 to 500."
          />
        </div>
      </FieldGroup>
    </FieldSet>
  );
}

function ScheduleSection() {
  const { control } = useProjectForm();
  const timeline = useWatch({ control, name: "timeline" });
  const { errors } = useFormState({ control, name: "milestones" });
  const { fields, append, remove } = useFieldArray({ control, name: "milestones" });
  const listError = firstErrorMessage(errors.milestones?.root) ?? errors.milestones?.message;

  return (
    <FieldSet>
      <FieldLegend>Schedule</FieldLegend>
      <FieldGroup className="gap-5">
        <FormDateRangePicker
          control={control}
          name="timeline"
          label="Timeline"
          required
          description="Calendar dates; they are sent as YYYY-MM-DD without a time zone."
        />
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium">Milestones</h4>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={fields.length >= MAX_MILESTONES}
              onClick={() => append({ title: "", dueDate: "" }, { shouldFocus: true })}
            >
              <PlusIcon aria-hidden="true" />
              Add milestone
            </Button>
          </div>
          {fields.length === 0 ? (
            <p className="text-sm text-muted-foreground">No milestones yet.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {fields.map((field, index) => (
                <li
                  key={field.id}
                  className="grid items-start gap-3 rounded-md border p-3 sm:grid-cols-[1fr_12rem_auto]"
                >
                  <FormInput
                    control={control}
                    name={`milestones.${index}.title`}
                    label={`Milestone ${index + 1} title`}
                    required
                  />
                  <FormDatePicker
                    control={control}
                    name={`milestones.${index}.dueDate`}
                    label="Due date"
                    required
                    min={timeline.from || undefined}
                    max={timeline.to || undefined}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="sm:mt-6"
                    aria-label={`Remove milestone ${index + 1}`}
                    onClick={() => remove(index)}
                  >
                    <TrashIcon aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ol>
          )}
          <FieldError>{listError}</FieldError>
        </div>
      </FieldGroup>
    </FieldSet>
  );
}

// A conditional field: the reason is shown (and required by the schema) only for confidential
// projects. Its value stays in the form while hidden, and the payload drops it.
function VisibilitySection() {
  const { control } = useProjectForm();
  const confidential = useWatch({ control, name: "confidential" });

  return (
    <FieldSet>
      <FieldLegend>Visibility</FieldLegend>
      <FieldGroup className="gap-5">
        <FormMultiSelect
          control={control}
          name="tags"
          label="Tags"
          options={tagOptions}
          placeholder="Select tags"
          description="Compliance projects must also be confidential (checked by the server)."
        />
        <FormCheckbox
          control={control}
          name="confidential"
          label="Confidential"
          description="Limits who can see the project outside its team."
        />
        {confidential ? (
          <FormTextarea
            control={control}
            name="confidentialReason"
            label="Reason for confidentiality"
            required
            rows={3}
          />
        ) : null}
      </FieldGroup>
    </FieldSet>
  );
}
