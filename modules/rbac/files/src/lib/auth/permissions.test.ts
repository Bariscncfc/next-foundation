import { describe, expect, it } from "vitest";

import {
  evaluateAccessPolicy,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  hasRole,
} from "@/lib/auth/permissions";
import { createTestUser } from "@/test/fixtures/session";

describe("permissions (deny by default)", () => {
  const user = createTestUser({
    roles: ["admin", "member"],
    permissions: ["projects:read", "projects:write"],
  });

  it("requires exact role and permission matches", () => {
    expect(hasRole(user, "admin")).toBe(true);
    expect(hasRole(user, "owner")).toBe(false);
    expect(hasPermission(user, "projects:read")).toBe(true);
    expect(hasPermission(user, "projects:delete")).toBe(false);
  });

  it("rejects empty requirement lists and null subjects", () => {
    expect(hasAnyPermission(user, [])).toBe(false);
    expect(hasAllPermissions(user, [])).toBe(false);
    expect(hasPermission(null, "projects:read")).toBe(false);
    expect(evaluateAccessPolicy(null, { requireAuth: true })).toBe(false);
  });

  it("evaluates combined role and permission policies", () => {
    expect(
      evaluateAccessPolicy(user, {
        roles: ["admin"],
        permissions: ["projects:write"],
      }),
    ).toBe(true);
    expect(
      evaluateAccessPolicy(user, {
        roles: ["owner"],
        permissions: ["projects:write"],
      }),
    ).toBe(false);
  });
});
