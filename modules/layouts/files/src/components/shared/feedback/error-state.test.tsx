import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ErrorState } from "@/components/shared/feedback/error-state";
import { renderWithProviders } from "@/test/render";

describe("ErrorState", () => {
  it("announces a safe message and supports retry", async () => {
    const onRetry = vi.fn();
    const { user } = renderWithProviders(
      <ErrorState
        title="Unable to load"
        description="Please try again."
        reference="digest_123"
        onRetry={onRetry}
      />,
      { auth: false },
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load");
    expect(screen.getByText(/digest_123/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
