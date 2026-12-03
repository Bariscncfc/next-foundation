import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthGuard } from "@/components/shared/auth/auth-guard";
import { createTestSession } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/render";

describe("AuthGuard", () => {
  it("renders children only when authenticated", () => {
    renderWithProviders(
      <AuthGuard fallback={<p>Sign in</p>}>
        <p>Private content</p>
      </AuthGuard>,
      { auth: { initialSession: createTestSession() } },
    );

    expect(screen.getByText("Private content")).toBeInTheDocument();
    expect(screen.queryByText("Sign in")).not.toBeInTheDocument();
  });

  it("shows the fallback when unauthenticated", () => {
    renderWithProviders(
      <AuthGuard fallback={<p>Sign in</p>}>
        <p>Private content</p>
      </AuthGuard>,
      { auth: { initialSession: null } },
    );

    expect(screen.getByText("Sign in")).toBeInTheDocument();
    expect(screen.queryByText("Private content")).not.toBeInTheDocument();
  });
});
