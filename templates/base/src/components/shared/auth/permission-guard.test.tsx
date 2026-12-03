import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PermissionGuard } from "@/components/shared/auth/permission-guard";
import { createTestSession } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/render";

describe("PermissionGuard", () => {
  it("allows access when the permission is present", () => {
    renderWithProviders(
      <PermissionGuard permission="projects:read" fallback={<p>Forbidden</p>}>
        <p>Allowed</p>
      </PermissionGuard>,
      {
        auth: {
          initialSession: createTestSession({
            user: { permissions: ["projects:read"] },
          }),
        },
      },
    );

    expect(screen.getByText("Allowed")).toBeInTheDocument();
  });

  it("denies access when the permission is missing", () => {
    renderWithProviders(
      <PermissionGuard permission="projects:delete" fallback={<p>Forbidden</p>}>
        <p>Allowed</p>
      </PermissionGuard>,
      {
        auth: {
          initialSession: createTestSession({
            user: { permissions: ["projects:read"] },
          }),
        },
      },
    );

    expect(screen.getByText("Forbidden")).toBeInTheDocument();
    expect(screen.queryByText("Allowed")).not.toBeInTheDocument();
  });
});
