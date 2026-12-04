export interface TestProject {
  readonly id: string;
  readonly name: string;
  readonly status: "active" | "archived";
}

export const fixtureProjects: TestProject[] = [
  { id: "prj_1", name: "Alpha", status: "active" },
  { id: "prj_2", name: "Beta", status: "archived" },
];

let projects = structuredClone(fixtureProjects);

export function resetProjectFixtures(): void {
  projects = structuredClone(fixtureProjects);
}

export function listProjects(): readonly TestProject[] {
  return projects;
}

export function getProject(id: string): TestProject | undefined {
  return projects.find((project) => project.id === id);
}

export function createProject(input: { readonly name: string }): TestProject {
  const project: TestProject = {
    id: `prj_${projects.length + 1}`,
    name: input.name,
    status: "active",
  };
  projects = [...projects, project];
  return project;
}

export function updateProject(
  id: string,
  patch: Partial<Pick<TestProject, "name" | "status">>,
): TestProject | undefined {
  const index = projects.findIndex((project) => project.id === id);
  if (index < 0) return undefined;
  const current = projects[index];
  if (!current) return undefined;
  const next = { ...current, ...patch };
  projects = projects.map((project, i) => (i === index ? next : project));
  return next;
}

export function deleteProject(id: string): boolean {
  const before = projects.length;
  projects = projects.filter((project) => project.id !== id);
  return projects.length < before;
}
