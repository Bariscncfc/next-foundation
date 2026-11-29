// Playground-only fixture data for the state management showcase (/showcase/state). The records
// live in memory and are shared by every visitor of this server process; restart the server to
// reset them. Nothing here is part of generated applications.

export type Role = "admin" | "member" | "viewer";

export interface PersonRecord {
  id: string;
  name: string;
  role: Role;
}

export const ROLES: readonly Role[] = ["admin", "member", "viewer"];
export const MAX_PEOPLE = 60;

const SEED_NAMES = [
  "Ada Lovelace",
  "Grace Hopper",
  "Katherine Johnson",
  "Alan Turing",
  "Margaret Hamilton",
  "Dennis Ritchie",
  "Barbara Liskov",
  "Donald Knuth",
  "Edsger Dijkstra",
  "Radia Perlman",
  "Hedy Lamarr",
  "John McCarthy",
  "Frances Allen",
  "Annie Easley",
  "Ken Thompson",
  "Shafi Goldwasser",
  "Vint Cerf",
  "Jean Bartik",
  "Claude Shannon",
  "Mary Allen Wilkes",
  "Niklaus Wirth",
  "Sophie Wilson",
  "Leslie Lamport",
];

const people: PersonRecord[] = SEED_NAMES.map((name, index) => ({
  id: `p${index + 1}`,
  name,
  role: ROLES[index % ROLES.length] ?? "member",
}));
let nextId = people.length + 1;

export interface PeopleQuery {
  search: string;
  role: Role | undefined;
  sortDirection: "asc" | "desc";
}

export function queryPeople({ search, role, sortDirection }: PeopleQuery): PersonRecord[] {
  const needle = search.toLowerCase();
  const matches = people.filter(
    (person) =>
      (role === undefined || person.role === role) && person.name.toLowerCase().includes(needle),
  );
  matches.sort((a, b) => a.name.localeCompare(b.name));
  if (sortDirection === "desc") matches.reverse();
  return matches.map((person) => ({ ...person }));
}

export function findPerson(id: string): PersonRecord | undefined {
  const person = people.find((candidate) => candidate.id === id);
  return person && { ...person };
}

export function addPerson(name: string, role: Role): PersonRecord | undefined {
  if (people.length >= MAX_PEOPLE) return undefined;
  const person: PersonRecord = { id: `p${nextId}`, name, role };
  nextId += 1;
  people.push(person);
  return { ...person };
}

export function renamePerson(id: string, name: string): PersonRecord | undefined {
  const person = people.find((candidate) => candidate.id === id);
  if (!person) return undefined;
  person.name = name;
  return { ...person };
}

export function removePerson(id: string): boolean {
  const index = people.findIndex((candidate) => candidate.id === id);
  if (index === -1) return false;
  people.splice(index, 1);
  return true;
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export function problem(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ status, ...body }), {
    status,
    headers: { "content-type": "application/problem+json" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The JSON body of a request as a record; anything else (invalid JSON, arrays) is empty. */
export async function readJsonRecord(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => undefined);
  return isRecord(body) ? body : {};
}

export function integerParam(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number | undefined {
  if (value === null || value === "") return fallback;
  if (!/^\d{1,6}$/.test(value)) return undefined;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : undefined;
}

/** Reads `search`, `role`, and `sortDirection`; `undefined` means a parameter was invalid. */
export function readPeopleQuery(params: URLSearchParams): PeopleQuery | undefined {
  const role = params.get("role");
  const sortDirection = params.get("sortDirection") ?? "asc";
  if (role !== null && !ROLES.some((candidate) => candidate === role)) return undefined;
  if (sortDirection !== "asc" && sortDirection !== "desc") return undefined;
  return {
    search: (params.get("search") ?? "").slice(0, 60),
    role: ROLES.find((candidate) => candidate === role),
    sortDirection,
  };
}
