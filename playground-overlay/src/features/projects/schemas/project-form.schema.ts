import type { FieldPath } from "react-hook-form";
import { z } from "zod";

import type { FieldErrorMappingOptions } from "@/lib/forms/field-errors.api";
import {
  dateOnlyInput,
  numberInput,
  optionalNumberInput,
  requiredDateRangeInput,
  toNumberInputValue,
} from "@/lib/forms/validation";
import { compareDateOnly } from "@/utils/dates";

import {
  EDITABLE_PROJECT_STATUSES,
  type Project,
  PROJECT_CATEGORIES,
  PROJECT_PRIORITIES,
  PROJECT_SUBCATEGORIES,
  PROJECT_TAGS,
  type ProjectPayload,
} from "./project.schema";

export const MAX_MILESTONES = 6;

const milestoneFormSchema = z.object({
  /** Server id of an existing milestone; new rows have none (useFieldArray keys rows itself). */
  id: z.string().optional(),
  title: z.string().trim().min(1, "Enter a milestone title.").max(80, "Use at most 80 characters."),
  dueDate: dateOnlyInput({ messages: { required: "Pick a due date." } }),
});

// Input types are what the fields hold (text for numbers, "" for empty selections and dates);
// output types are what the submit handler receives. Field-level rules run first; the cross-field
// rules in `superRefine` run once every field is individually valid.
export const projectFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Use at least 3 characters.")
      .max(80, "Use at most 80 characters."),
    status: z.enum(EDITABLE_PROJECT_STATUSES, { error: "Choose a status." }),
    priority: z.enum(PROJECT_PRIORITIES, { error: "Choose a priority." }),
    category: z.string().pipe(z.enum(PROJECT_CATEGORIES, { error: "Choose a category." })),
    subcategory: z.string().min(1, "Choose a subcategory."),
    ownerId: z.string().min(1, "Choose an owner."),
    budget: optionalNumberInput({ min: 0, max: 10_000_000 }),
    headcount: numberInput({ integer: true, min: 1, max: 500 }),
    timeline: requiredDateRangeInput({ messages: { required: "Pick a date." } }),
    tags: z.array(z.enum(PROJECT_TAGS)).max(4, "Choose up to 4 tags."),
    confidential: z.boolean(),
    confidentialReason: z.string().trim().max(200, "Use at most 200 characters."),
    milestones: z
      .array(milestoneFormSchema)
      .max(MAX_MILESTONES, `Add up to ${MAX_MILESTONES} milestones.`),
  })
  .superRefine((values, ctx) => {
    const subcategories: readonly string[] = PROJECT_SUBCATEGORIES[values.category];
    if (!subcategories.includes(values.subcategory)) {
      ctx.addIssue({
        code: "custom",
        path: ["subcategory"],
        message: "Choose a subcategory of the selected category.",
      });
    }
    if (values.confidential && values.confidentialReason === "") {
      ctx.addIssue({
        code: "custom",
        path: ["confidentialReason"],
        message: "Explain why the project is confidential.",
      });
    }
    values.milestones.forEach((milestone, index) => {
      const { from, to } = values.timeline;
      if (
        compareDateOnly(milestone.dueDate, from) < 0 ||
        compareDateOnly(milestone.dueDate, to) > 0
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["milestones", index, "dueDate"],
          message: "Pick a date within the project timeline.",
        });
      }
    });
  });

export type ProjectFormInput = z.input<typeof projectFormSchema>;
export type ProjectFormOutput = z.output<typeof projectFormSchema>;

export function emptyProjectFormValues(): ProjectFormInput {
  return {
    name: "",
    status: "planned",
    priority: "medium",
    category: "",
    subcategory: "",
    ownerId: "",
    budget: "",
    headcount: "1",
    timeline: { from: "", to: "" },
    tags: [],
    confidential: false,
    confidentialReason: "",
    milestones: [],
  };
}

/** Form values for an existing project. An archived project is never edited (the server refuses). */
export function toProjectFormValues(project: Project): ProjectFormInput {
  return {
    name: project.name,
    status: project.status === "archived" ? "completed" : project.status,
    priority: project.priority,
    category: project.category,
    subcategory: project.subcategory,
    ownerId: project.ownerId,
    budget: toNumberInputValue(project.budget),
    headcount: String(project.headcount),
    timeline: { from: project.startDate, to: project.endDate ?? "" },
    tags: [...project.tags],
    confidential: project.confidential,
    confidentialReason: project.confidentialReason ?? "",
    milestones: project.milestones.map((milestone) => ({ ...milestone })),
  };
}

export function toProjectPayload(values: ProjectFormOutput): ProjectPayload {
  return {
    name: values.name,
    status: values.status,
    priority: values.priority,
    category: values.category,
    subcategory: values.subcategory,
    ownerId: values.ownerId,
    budget: values.budget,
    headcount: values.headcount,
    startDate: values.timeline.from,
    endDate: values.timeline.to,
    tags: values.tags,
    confidential: values.confidential,
    confidentialReason: values.confidential ? values.confidentialReason : null,
    milestones: values.milestones,
  };
}

/**
 * Backend field names this form accepts. The backend speaks ASP.NET Core
 * (`Name`, `Milestones[0].Title`, `EndDate`); segments are camel-cased before matching, and anything
 * not listed here (such as `CostCenter`) becomes a form-level message.
 */
export const projectFieldErrorMapping: FieldErrorMappingOptions<ProjectFormInput> = {
  fields: [
    "name",
    "status",
    "priority",
    "category",
    "subcategory",
    "ownerId",
    "budget",
    "headcount",
    "tags",
    "confidential",
    "confidentialReason",
    "milestones",
  ],
  aliases: { startDate: "timeline.from", endDate: "timeline.to", owner: "ownerId" },
  resolve: ([list, index, key, ...rest]): FieldPath<ProjectFormInput> | undefined => {
    if (list !== "milestones" || rest.length > 0 || index === undefined || !/^\d$/.test(index)) {
      return undefined;
    }
    const position = Number(index);
    if (position >= MAX_MILESTONES) return undefined;
    if (key === "title") return `milestones.${position}.title`;
    if (key === "dueDate") return `milestones.${position}.dueDate`;
    return undefined;
  },
};
