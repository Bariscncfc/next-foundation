import { z } from "zod";

export const PROJECT_STATUSES = ["planned", "active", "on-hold", "completed", "archived"] as const;
export const EDITABLE_PROJECT_STATUSES = ["planned", "active", "on-hold", "completed"] as const;
export const PROJECT_PRIORITIES = ["low", "medium", "high"] as const;
export const PROJECT_CATEGORIES = ["engineering", "design", "operations"] as const;
export const PROJECT_TAGS = [
  "customer-facing",
  "internal",
  "compliance",
  "research",
  "migration",
  "quick-win",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];
export type ProjectTag = (typeof PROJECT_TAGS)[number];

export const PROJECT_SUBCATEGORIES = {
  engineering: ["frontend", "backend", "infrastructure"],
  design: ["research", "visual", "content"],
  operations: ["finance", "legal", "people"],
} as const satisfies Record<ProjectCategory, readonly string[]>;

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: "Planned",
  active: "Active",
  "on-hold": "On hold",
  completed: "Completed",
  archived: "Archived",
};
export const PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};
export const CATEGORY_LABELS: Record<ProjectCategory, string> = {
  engineering: "Engineering",
  design: "Design",
  operations: "Operations",
};
export const TAG_LABELS: Record<ProjectTag, string> = {
  "customer-facing": "Customer-facing",
  internal: "Internal",
  compliance: "Compliance",
  research: "Research",
  migration: "Migration",
  "quick-win": "Quick win",
};

export function subcategoryLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

// ---- API responses --------------------------------------------------------------------------

export const attachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  size: z.number().int().nonnegative(),
  type: z.string(),
});
export type ProjectAttachment = z.output<typeof attachmentSchema>;

export const milestoneSchema = z.object({ id: z.string(), title: z.string(), dueDate: z.string() });

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(PROJECT_STATUSES),
  priority: z.enum(PROJECT_PRIORITIES),
  category: z.enum(PROJECT_CATEGORIES),
  subcategory: z.string(),
  ownerId: z.string(),
  ownerName: z.string(),
  budget: z.number().nullable(),
  headcount: z.number().int(),
  startDate: z.string(),
  endDate: z.string().nullable(),
  tags: z.array(z.enum(PROJECT_TAGS)),
  confidential: z.boolean(),
  confidentialReason: z.string().nullable(),
  milestones: z.array(milestoneSchema),
  attachments: z.array(attachmentSchema),
  updatedAt: z.string(),
  /** What the server allows the current user to do with this row. */
  capabilities: z.object({ canEdit: z.boolean(), canDelete: z.boolean() }),
});
export type Project = z.output<typeof projectSchema>;

/** Page-based response; compatible with `PageResponse<Project>` from `@/types/pagination`. */
export const projectPageSchema = z.object({
  items: z.array(projectSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  totalItems: z.number().int(),
  totalPages: z.number().int(),
});
export type ProjectPage = z.output<typeof projectPageSchema>;

/** Cursor-based response without a total; compatible with `CursorResponse<Project>`. */
export const projectCursorPageSchema = z.object({
  items: z.array(projectSchema),
  nextCursor: z.string().nullable(),
});
export type ProjectCursorPage = z.output<typeof projectCursorPageSchema>;

export const ownerSchema = z.object({ id: z.string(), name: z.string(), department: z.string() });
export type ProjectOwner = z.output<typeof ownerSchema>;
export const ownerListSchema = z.object({ items: z.array(ownerSchema) });

export const bulkArchiveResultSchema = z.object({
  archived: z.array(z.string()),
  skipped: z.array(z.string()),
});
export type BulkArchiveResult = z.output<typeof bulkArchiveResultSchema>;

/** The JSON body of create and update requests. */
export interface ProjectPayload {
  readonly name: string;
  readonly status: (typeof EDITABLE_PROJECT_STATUSES)[number];
  readonly priority: ProjectPriority;
  readonly category: ProjectCategory;
  readonly subcategory: string;
  readonly ownerId: string;
  readonly budget: number | null;
  readonly headcount: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly tags: readonly ProjectTag[];
  readonly confidential: boolean;
  readonly confidentialReason: string | null;
  readonly milestones: readonly { id?: string; title: string; dueDate: string }[];
}
