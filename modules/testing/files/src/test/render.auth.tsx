import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactElement, type ReactNode, StrictMode } from "react";

import { createQueryClient } from "@/lib/query/query-client";
import { AuthProvider, type AuthProviderProps } from "@/providers/auth-provider";
import { createTestSession } from "@/test/fixtures/session";

export interface RenderWithProvidersOptions extends Omit<RenderOptions, "wrapper"> {
  readonly queryClient?: QueryClient;
  readonly auth?: Partial<AuthProviderProps> | false;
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
 * Renders UI with a fresh QueryClient and optional AuthProvider.
 * Prefer this over raw `render` for feature and provider-bound components.
 *
 * Expects the `query` module to be selected with `auth` (composition validation should flag
 * `testing`+`auth` without `query`).
 */
export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const {
    queryClient = createTestQueryClient(),
    auth = { initialSession: createTestSession() },
    strictMode = false,
    ...renderOptions
  } = options;

  function Wrapper({ children }: { readonly children: ReactNode }) {
    let tree: ReactNode = children;

    if (auth !== false) {
      tree = (
        <AuthProvider initialSession={null} {...auth}>
          {tree}
        </AuthProvider>
      );
    }

    tree = <QueryClientProvider client={queryClient}>{tree}</QueryClientProvider>;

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
