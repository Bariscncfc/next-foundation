// Playground-only fixture backend for the data management showcase (/showcase/data-management).
// Records are generated deterministically, scoped by tenant, and kept in memory for this server
// process (restart to reset). Nothing here is part of generated applications.

export const STATUSES = ["planned", "active", "on-hold", "completed", "archived"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export const CATEGORIES = ["engineering", "design", "operations"] as const;
export const SUBCATEGORIES = {
  engineering: ["frontend", "backend", "infrastructure"],
  design: ["research", "visual", "content"],
  operations: ["finance", "legal", "people"],
} as const satisfies Record<(typeof CATEGORIES)[number], readonly string[]>;
export const TAGS = [
  "customer-facing",
  "internal",
  "compliance",
  "research",
  "migration",
  "quick-win",
] as const;
export const SORT_FIELDS = ["name", "startDate", "budget", "updatedAt"] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Category = (typeof CATEGORIES)[number];
export type Tag = (typeof TAGS)[number];
export type SortField = (typeof SORT_FIELDS)[number];

export interface OwnerRecord {
  id: string;
  tenantId: string;
  name: string;
  department: string;
}

export interface MilestoneRecord {
  id: string;
  title: string;
  dueDate: string;
}

export interface AttachmentRecord {
  id: string;
  name: string;
  size: number;
  type: string;
}

export interface ProjectRecord {
  id: string;
  tenantId: string;
  name: string;
  status: Status;
  priority: Priority;
  category: Category;
  subcategory: string;
  ownerId: string;
  budget: number | null;
  headcount: number;
  startDate: string;
  endDate: string | null;
  tags: Tag[];
  confidential: boolean;
  confidentialReason: string | null;
  milestones: MilestoneRecord[];
  attachments: AttachmentRecord[];
  updatedAt: string;
}

const OWNER_SEED: readonly (readonly [string, string, string])[] = [
  ["acme-corp", "Ada Lovelace", "Engineering"],
  ["acme-corp", "Grace Hopper", "Engineering"],
  ["acme-corp", "Katherine Johnson", "Operations"],
  ["acme-corp", "Alan Turing", "Research"],
  ["acme-corp", "Margaret Hamilton", "Engineering"],
  ["acme-corp", "Barbara Liskov", "Engineering"],
  ["acme-corp", "Radia Perlman", "Infrastructure"],
  ["acme-corp", "Hedy Lamarr", "Design"],
  ["acme-corp", "Frances Allen", "Research"],
  ["acme-corp", "Annie Easley", "Operations"],
  ["acme-corp", "Shafi Goldwasser", "Security"],
  ["acme-corp", "Jean Bartik", "Design"],
  ["acme-corp", "Sophie Wilson", "Engineering"],
  ["acme-corp", "Leslie Lamport", "Infrastructure"],
  ["acme-corp", "Mary Allen Wilkes", "Design"],
  ["acme-corp", "Evelyn Boyd Granville", "Finance"],
  ["acme-corp", "Joan Clarke", "Security"],
  ["acme-corp", "Karen Spärck Jones", "Research"],
  ["globex-inc", "Linus Torvalds", "Engineering"],
  ["globex-inc", "Ken Thompson", "Engineering"],
  ["globex-inc", "Dennis Ritchie", "Infrastructure"],
];

const owners: OwnerRecord[] = OWNER_SEED.map(([tenantId, name, department], index) => ({
  id: `own_${String(index + 1).padStart(2, "0")}`,
  tenantId,
  name,
  department,
}));

const NAME_FIRST = ["Apollo", "Borealis", "Cobalt", "Delta", "Ember", "Falcon", "Granite", "Helix"];
const NAME_SECOND = ["Portal", "Pipeline", "Atlas", "Ledger", "Beacon", "Gateway", "Compass"];
const MILESTONE_TITLES = ["Kickoff", "Design review", "Beta", "Launch", "Retrospective"];

const DAY_MS = 86_400_000;
const SEED_EPOCH = Date.UTC(2026, 0, 5);
const SEED_UPDATED = Date.UTC(2026, 5, 1, 9);

function seedDate(offsetDays: number): string {
  return new Date(SEED_EPOCH + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function seedProject(index: number, tenantId: string, ownerPool: OwnerRecord[]): ProjectRecord {
  const category = CATEGORIES[index % CATEGORIES.length] ?? "engineering";
  const subcategories = SUBCATEGORIES[category];
  const startOffset = index * 9;
  const confidential = index % 9 === 4;
  const status: Status = index % 11 === 10 ? "archived" : (STATUSES[index % 4] ?? "planned");
  return {
    id: `prj_${String(index + 1).padStart(3, "0")}`,
    tenantId,
    name: `${NAME_FIRST[index % NAME_FIRST.length]} ${NAME_SECOND[Math.floor(index / NAME_FIRST.length) % NAME_SECOND.length]}`,
    status,
    priority: PRIORITIES[index % PRIORITIES.length] ?? "medium",
    category,
    subcategory: subcategories[Math.floor(index / 2) % subcategories.length] ?? subcategories[0],
    ownerId: ownerPool[index % ownerPool.length]?.id ?? "own_01",
    budget: index % 6 === 5 ? null : 5_000 + ((index * 13_750) % 180_000) + (index % 2) * 0.5,
    headcount: 1 + ((index * 7) % 12),
    startDate: seedDate(startOffset),
    endDate: index % 7 === 6 ? null : seedDate(startOffset + 60 + (index % 5) * 15),
    tags: TAGS.filter((_, tagIndex) => (index + tagIndex) % 4 === 0),
    confidential,
    confidentialReason: confidential ? "Customer contract under NDA." : null,
    milestones: MILESTONE_TITLES.slice(0, 1 + (index % 3)).map((title, milestoneIndex) => ({
      id: `ms_${index + 1}_${milestoneIndex + 1}`,
      title,
      dueDate: seedDate(startOffset + 14 * (milestoneIndex + 1)),
    })),
    attachments: [],
    updatedAt: new Date(SEED_UPDATED + index * 3_600_000).toISOString(),
  };
}

const acmeOwners = owners.filter((owner) => owner.tenantId === "acme-corp");
const globexOwners = owners.filter((owner) => owner.tenantId === "globex-inc");

const projects: ProjectRecord[] = [
  ...Array.from({ length: 47 }, (_, index) => seedProject(index, "acme-corp", acmeOwners)),
  ...Array.from({ length: 3 }, (_, index) => seedProject(47 + index, "globex-inc", globexOwners)),
];
let nextProjectNumber = projects.length + 1;
let nextAttachmentNumber = 1;
let requestCounter = 0;

export const MAX_PROJECTS_PER_TENANT = 80;
export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const ATTACHMENT_TYPES: Readonly<Record<string, readonly string[]>> = {
  "application/pdf": [".pdf"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "text/plain": [".txt"],
};

export function nextRequestId(): string {
  requestCounter += 1;
  return `req_projects_${String(requestCounter).padStart(5, "0")}`;
}

// ---- Reads ----------------------------------------------------------------------------------

export interface ProjectQuery {
  search: string;
  statuses: Status[];
  priority: Priority | undefined;
  confidential: boolean | undefined;
  startFrom: string | undefined;
  startTo: string | undefined;
  sortBy: SortField;
  sortDirection: "asc" | "desc";
}

function compareBy(field: SortField, a: ProjectRecord, b: ProjectRecord): number {
  if (field === "budget") {
    // Projects without a budget sort last in ascending order.
    if (a.budget === b.budget) return 0;
    if (a.budget === null) return 1;
    if (b.budget === null) return -1;
    return a.budget - b.budget;
  }
  return a[field].localeCompare(b[field]);
}

export function queryProjects(tenantId: string, query: ProjectQuery): ProjectRecord[] {
  const needle = query.search.toLowerCase();
  const matches = projects.filter(
    (project) =>
      project.tenantId === tenantId &&
      project.name.toLowerCase().includes(needle) &&
      (query.statuses.length === 0 || query.statuses.includes(project.status)) &&
      (query.priority === undefined || project.priority === query.priority) &&
      (query.confidential === undefined || project.confidential === query.confidential) &&
      (query.startFrom === undefined || project.startDate >= query.startFrom) &&
      (query.startTo === undefined || project.startDate <= query.startTo),
  );
  const direction = query.sortDirection === "desc" ? -1 : 1;
  matches.sort((a, b) => direction * compareBy(query.sortBy, a, b) || a.id.localeCompare(b.id));
  return matches.map(cloneProject);
}

export function listTenantProjectsByName(tenantId: string): ProjectRecord[] {
  return projects
    .filter((project) => project.tenantId === tenantId)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .map(cloneProject);
}

export function findProject(tenantId: string, id: string): ProjectRecord | undefined {
  const project = projects.find(
    (candidate) => candidate.id === id && candidate.tenantId === tenantId,
  );
  return project && cloneProject(project);
}

export function findOwner(tenantId: string, id: string): OwnerRecord | undefined {
  return owners.find((owner) => owner.id === id && owner.tenantId === tenantId);
}

export function searchOwners(tenantId: string, search: string, limit: number): OwnerRecord[] {
  const needle = search.toLowerCase();
  return owners
    .filter((owner) => owner.tenantId === tenantId && owner.name.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function isNameTaken(tenantId: string, name: string, exceptId?: string): boolean {
  const normalized = name.trim().toLowerCase();
  return projects.some(
    (project) =>
      project.tenantId === tenantId &&
      project.id !== exceptId &&
      project.name.toLowerCase() === normalized,
  );
}

// ---- Writes ---------------------------------------------------------------------------------

export type ProjectWrite = Omit<ProjectRecord, "id" | "tenantId" | "attachments" | "updatedAt">;

export function createProject(tenantId: string, input: ProjectWrite): ProjectRecord | undefined {
  if (
    projects.filter((project) => project.tenantId === tenantId).length >= MAX_PROJECTS_PER_TENANT
  ) {
    return undefined;
  }
  const project: ProjectRecord = {
    ...input,
    id: `prj_${String(nextProjectNumber).padStart(3, "0")}`,
    tenantId,
    attachments: [],
    updatedAt: new Date().toISOString(),
  };
  nextProjectNumber += 1;
  projects.push(project);
  return cloneProject(project);
}

export function updateProject(
  tenantId: string,
  id: string,
  input: ProjectWrite,
): ProjectRecord | undefined {
  const project = projects.find(
    (candidate) => candidate.id === id && candidate.tenantId === tenantId,
  );
  if (!project) return undefined;
  Object.assign(project, input, { updatedAt: new Date().toISOString() });
  return cloneProject(project);
}

export function deleteProject(tenantId: string, id: string): boolean {
  const index = projects.findIndex(
    (candidate) => candidate.id === id && candidate.tenantId === tenantId,
  );
  if (index === -1) return false;
  projects.splice(index, 1);
  return true;
}

export function archiveProjects(
  tenantId: string,
  ids: readonly string[],
): { archived: string[]; skipped: string[] } {
  const archived: string[] = [];
  const skipped: string[] = [];
  for (const id of ids) {
    const project = projects.find(
      (candidate) => candidate.id === id && candidate.tenantId === tenantId,
    );
    if (!project || project.status === "archived") {
      skipped.push(id);
      continue;
    }
    project.status = "archived";
    project.updatedAt = new Date().toISOString();
    archived.push(id);
  }
  return { archived, skipped };
}

export function addAttachments(
  tenantId: string,
  id: string,
  files: readonly { name: string; size: number; type: string }[],
): ProjectRecord | undefined {
  const project = projects.find(
    (candidate) => candidate.id === id && candidate.tenantId === tenantId,
  );
  if (!project) return undefined;
  for (const file of files) {
    project.attachments.push({
      id: `att_${String(nextAttachmentNumber).padStart(4, "0")}`,
      name: file.name,
      size: file.size,
      type: file.type,
    });
    nextAttachmentNumber += 1;
  }
  project.updatedAt = new Date().toISOString();
  return cloneProject(project);
}

function cloneProject(project: ProjectRecord): ProjectRecord {
  return {
    ...project,
    tags: [...project.tags],
    milestones: project.milestones.map((milestone) => ({ ...milestone })),
    attachments: project.attachments.map((attachment) => ({ ...attachment })),
  };
}
