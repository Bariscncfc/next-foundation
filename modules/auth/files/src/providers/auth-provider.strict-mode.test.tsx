import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { describe, expect, it } from "vitest";

import { useAuth } from "@/hooks/use-auth";
import { scopedQueryKey } from "@/lib/auth/client/query-isolation";
import { createTestSession, createTestUser } from "@/test/fixtures/session";
import { renderWithProviders } from "@/test/render";

function cacheListenerCount(queryClient: QueryClient): number {
  // QueryCache.listeners is protected in TanStack Query types; tests need the settled size.
  return (queryClient.getQueryCache() as unknown as { listeners: ReadonlySet<unknown> }).listeners
    .size;
}

function CacheProbe() {
  const queryClient = useQueryClient();
  const { session, logout, login } = useAuth();
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function seed() {
      const user = session?.user;
      if (!user) {
        setSeeded(false);
        return;
      }

      queryClient.setQueryData(scopedQueryKey(user, "projects", "mine"), ["private-data"]);
      await queryClient.fetchQuery({
        queryKey: ["announcements"],
        queryFn: async () => ["public-data"] as const,
        meta: { authScope: "public" },
        staleTime: Infinity,
      });
      if (!cancelled) setSeeded(true);
    }

    void seed();
    return () => {
      cancelled = true;
    };
  }, [queryClient, session]);

  return (
    <div>
      <p>seeded:{seeded ? "yes" : "no"}</p>
      <button type="button" onClick={() => void logout()}>
        Sign out
      </button>
      <button
        type="button"
        onClick={() =>
          void login({
            identifier: "grace@example.com",
            secret: "secret",
          })
        }
      >
        Switch user
      </button>
    </div>
  );
}

describe("AuthProvider Strict Mode regression", () => {
  it("keeps a single cache subscription after Strict Mode remount and isolates private cache on logout", async () => {
    const ada = createTestUser();
    const session = createTestSession({ user: ada });
    const { user, queryClient } = renderWithProviders(<CacheProbe />, {
      strictMode: true,
      auth: { initialSession: session },
    });

    await waitFor(() => {
      expect(screen.getByText("seeded:yes")).toBeInTheDocument();
    });
    // Parent AuthProvider effects attach after child seed effects; assert the settled guard count.
    await waitFor(() => {
      expect(cacheListenerCount(queryClient)).toBe(1);
    });
    expect(queryClient.getQueryData(scopedQueryKey(ada, "projects", "mine"))).toEqual([
      "private-data",
    ]);
    expect(queryClient.getQueryData(["announcements"])).toEqual(["public-data"]);

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(queryClient.getQueryData(scopedQueryKey(ada, "projects", "mine"))).toBeUndefined();
    });
    expect(queryClient.getQueryData(["announcements"])).toEqual(["public-data"]);
    expect(cacheListenerCount(queryClient)).toBe(1);
  });

  it("clears the previous identity's private cache when the authenticated user changes", async () => {
    const ada = createTestUser({ id: "user_ada", tenantId: "acme" });
    const grace = createTestUser({ id: "user_grace", tenantId: "acme" });
    const graceSession = createTestSession({ user: grace });

    const { user, queryClient } = renderWithProviders(<CacheProbe />, {
      strictMode: true,
      auth: {
        initialSession: createTestSession({ user: ada }),
        actions: {
          login: async () => ({
            status: "authenticated",
            session: graceSession,
            redirectTo: "/",
          }),
        },
      },
    });

    await waitFor(() => {
      expect(queryClient.getQueryData(scopedQueryKey(ada, "projects", "mine"))).toEqual([
        "private-data",
      ]);
    });

    await user.click(screen.getByRole("button", { name: "Switch user" }));

    await waitFor(() => {
      expect(queryClient.getQueryData(scopedQueryKey(ada, "projects", "mine"))).toBeUndefined();
    });
  });
});
