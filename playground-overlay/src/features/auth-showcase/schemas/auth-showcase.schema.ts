import { z } from "zod";

export const privateNoteSchema = z.object({
  id: z.string(),
  title: z.string(),
  classification: z.string(),
});

export const privateNotesResponseSchema = z.object({
  ownerId: z.string(),
  ownerName: z.string(),
  tenantId: z.string(),
  rotationCount: z.number(),
  notes: z.array(privateNoteSchema),
});

export type PrivateNotesResponse = z.output<typeof privateNotesResponseSchema>;

export const publicAnnouncementsSchema = z.object({
  announcements: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
    }),
  ),
});

export type PublicAnnouncementsResponse = z.output<typeof publicAnnouncementsSchema>;

export interface DemoIdentityCard {
  readonly identifier: string;
  readonly demoSecret: string;
  readonly label: string;
  readonly summary: string;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
  readonly tenantId: string;
}

export const DEMO_IDENTITY_CARDS: readonly DemoIdentityCard[] = Object.freeze([
  {
    identifier: "ada@demo.example",
    demoSecret: "demo-admin-pass",
    label: "Ada Lovelace (Admin)",
    summary: "Full administrative access in tenant acme-corp (audit, billing, projects, members).",
    roles: ["admin"],
    permissions: [
      "workspace:read",
      "projects:read",
      "projects:write",
      "members:read",
      "members:manage",
      "billing:manage",
      "audit:read",
    ],
    tenantId: "acme-corp",
  },
  {
    identifier: "grace@demo.example",
    demoSecret: "demo-editor-pass",
    label: "Grace Hopper (Editor)",
    summary: "Project read/write access in tenant acme-corp; no admin or billing permissions.",
    roles: ["editor"],
    permissions: ["workspace:read", "projects:read", "projects:write", "members:read"],
    tenantId: "acme-corp",
  },
  {
    identifier: "linus@demo.example",
    demoSecret: "demo-viewer-pass",
    label: "Linus Viewer (Read-only, Tenant B)",
    summary: "Read-only viewer in separate tenant globex-inc; cannot write projects or view admin.",
    roles: ["viewer"],
    permissions: ["workspace:read", "projects:read"],
    tenantId: "globex-inc",
  },
]);
