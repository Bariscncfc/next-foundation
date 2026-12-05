import { render, type RenderOptions, type RenderResult } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactElement, type ReactNode, StrictMode } from "react";

export interface RenderWithProvidersOptions extends Omit<RenderOptions, "wrapper"> {
  readonly strictMode?: boolean;
  /** Optional outer wrapper (for example a feature-specific provider). */
  readonly wrapper?: (props: { readonly children: ReactNode }) => ReactNode;
}

export interface RenderWithProvidersResult extends RenderResult {
  readonly user: ReturnType<typeof userEvent.setup>;
}

/**
 * Renders UI with user-event. Optional peers (Query / Auth) are staged by overwrite when those
 * modules are selected — see `render.query.tsx` and `render.auth.tsx`.
 */
export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult {
  const { strictMode = false, wrapper: OuterWrapper, ...renderOptions } = options;

  function Wrapper({ children }: { readonly children: ReactNode }) {
    let tree: ReactNode = children;
    if (OuterWrapper !== undefined) {
      tree = <>{OuterWrapper({ children: tree })}</>;
    }
    if (strictMode) {
      tree = <StrictMode>{tree}</StrictMode>;
    }
    return <>{tree}</>;
  }

  return {
    user: userEvent.setup(),
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
  };
}
