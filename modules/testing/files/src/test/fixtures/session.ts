import type { AuthUser, PublicSession } from "@/lib/auth/types";

export function createTestUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "user_ada",
    email: "ada@example.com",
    name: "Ada Lovelace",
    roles: ["member"],
    permissions: ["projects:read"],
    tenantId: "acme-corp",
    ...overrides,
  };
}

export function createTestSession(
  overrides: Omit<Partial<PublicSession>, "user"> & {
    readonly user?: Partial<AuthUser>;
  } = {},
): PublicSession {
  const { user: userOverrides, ...sessionOverrides } = overrides;
  return {
    user: createTestUser(userOverrides),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    ...sessionOverrides,
  };
}
