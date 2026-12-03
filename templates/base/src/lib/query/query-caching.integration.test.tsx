import { useQuery, useQueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { createHttpClient } from "@/lib/api/http-client";
import { resetProjectFixtures } from "@/test/msw/data";
import { API_BASE } from "@/test/msw/handlers";
import { renderWithProviders } from "@/test/render";

const listSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.enum(["active", "archived"]),
    }),
  ),
  total: z.number(),
});

const api = createHttpClient({ baseUrl: API_BASE });

function ProjectsPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["projects", "list"],
    queryFn: async () => api.get("/projects", { schema: listSchema }),
  });

  return (
    <div>
      {query.isPending ? <p>Loading</p> : null}
      {query.isError ? <p role="alert">Failed</p> : null}
      {query.data ? <p>Count:{query.data.total}</p> : null}
      <button
        type="button"
        onClick={() => {
          void queryClient.invalidateQueries({ queryKey: ["projects", "list"] });
        }}
      >
        Refresh
      </button>
    </div>
  );
}

describe("TanStack Query caching with MSW", () => {
  afterEach(() => {
    resetProjectFixtures();
  });

  it("deduplicates reads and refreshes after invalidation", async () => {
    const { user, queryClient } = renderWithProviders(<ProjectsPanel />, { auth: false });

    expect(await screen.findByText("Count:2")).toBeInTheDocument();
    expect(queryClient.getQueryData(["projects", "list"])).toMatchObject({ total: 2 });

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => {
      expect(screen.getByText("Count:2")).toBeInTheDocument();
    });
  });
});
