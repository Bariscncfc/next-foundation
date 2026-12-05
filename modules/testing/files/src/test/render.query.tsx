import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactElement, type ReactNode, StrictMode } from "react";

import { createQueryClient } from "@/lib/query/query-client";

export interface RenderWithProvidersOptions extends Omit<RenderOptions, "wrapper"> {
  readonly queryClient?: QueryClient;
  /** Auth is unavailable without the auth module; accepted for call-site compatibility. */
  readonly auth?: false;
  readonly strictMode?: boolean;
}

export interface RenderWithProvidersResult extends RenderResult {
  readonly user: ReturnType<typeof userEvent.setup>;
  readonly queryClient: QueryClient;
}

function createTestQueryClient(): QueryClient {
  return createQueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

/**
 * Renders UI with a fresh QueryClient. Prefer this over raw `render` for query-bound components.
 * Auth-aware rendering is staged by `render.auth.tsx` when the `auth` module is selected.
 */
export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const {
    queryClient = createTestQueryClient(),
    auth: _auth = false,
    strictMode = false,
    ...renderOptions
  } = options;

  function Wrapper({ children }: { readonly children: ReactNode }) {
    let tree: ReactNode = <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    if (strictMode) {
      tree = <StrictMode>{tree}</StrictMode>;
    }
    return <>{tree}</>;
  }

  return {
    user: userEvent.setup(),
    queryClient,
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
  };
}
