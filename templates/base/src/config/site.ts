import { clientEnv } from "@/config/env.client";

/** Optional publisher identity for `Organization` structured data. Only add real information. */
export interface OrganizationConfig {
  readonly name: string;
  /** Absolute URL of the organization's website. */
  readonly url: string;
  /** Absolute URL of a logo image (at least 112×112 pixels). */
  readonly logo?: string;
  /** Absolute URLs of official profiles (for example a company page). */
  readonly sameAs?: readonly string[];
}

export interface SiteConfig {
  readonly name: string;
  /** Default description. With the i18n module, `metadata.siteDescription` messages take precedence. */
  readonly description: string;
  readonly titleTemplate: string;
  /**
   * Trusted canonical origin from `NEXT_PUBLIC_APP_URL`, or `undefined` when it is not configured.
   * Without it, pages render without canonical, hreflang, or sitemap URLs and are never indexable.
   */
  readonly url: string | undefined;
  /** Size of the generated Open Graph image (`opengraph-image.tsx`). */
  readonly ogImage: { readonly width: number; readonly height: number };
  /** `Organization` JSON-LD is rendered only when this is set. */
  readonly organization: OrganizationConfig | undefined;
}

export const siteConfig: SiteConfig = {
  name: "Next Foundation",
  description:
    "A server-first Next.js App Router foundation with strict TypeScript and Tailwind CSS.",
  titleTemplate: "%s | Next Foundation",
  url: clientEnv.NEXT_PUBLIC_APP_URL ? new URL(clientEnv.NEXT_PUBLIC_APP_URL).origin : undefined,
  ogImage: { width: 1200, height: 630 },
  organization: undefined,
};
