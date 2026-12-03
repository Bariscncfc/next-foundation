import { zodResolver } from "@hookform/resolvers/zod";
import { screen, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { FormInput } from "@/components/shared/forms/form-input";
import { renderWithProviders } from "@/test/render";

const schema = z.object({
  name: z.string().trim().min(1, "Name is required."),
});

type FormValues = z.infer<typeof schema>;

function NameForm() {
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "" },
    mode: "onSubmit",
  });

  return (
    <form
      onSubmit={(event) => {
        void form.handleSubmit(() => undefined)(event);
      }}
    >
      <FormInput control={form.control} name="name" label="Name" required />
      <button type="submit">Save</button>
    </form>
  );
}

describe("FormInput", () => {
  it("associates validation errors for assistive technology", async () => {
    const { user } = renderWithProviders(<NameForm />, { auth: false });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const input = await screen.findByLabelText(/Name/);
    await waitFor(() => {
      expect(input).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getByText("Name is required.")).toBeInTheDocument();
  });

  it("accepts typed input through user-event", async () => {
    const { user } = renderWithProviders(<NameForm />, { auth: false });

    const input = screen.getByLabelText(/Name/);
    await user.type(input, "Alpha");
    expect(input).toHaveValue("Alpha");
  });
});
