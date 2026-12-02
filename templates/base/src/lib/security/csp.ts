// Content Security Policy builder. Pure and dependency-free: `next.config.ts` and the Proxy both
// use it, so one directive list defines the policy for both rendering strategies.
import type { CspSourceDirective, SecurityConfig } from "../../config/security";

/** Request header that carries the per-request nonce from the Proxy to Server Components. */
export const CSP_NONCE_HEADER = "x-nonce";

/** `report-to` group name, declared by the `Reporting-Endpoints` header. */
export const CSP_REPORT_GROUP = "csp-endpoint";

export type CspHeaderName = "Content-Security-Policy" | "Content-Security-Policy-Report-Only";

export interface CspOptions {
  readonly config: SecurityConfig;
  /** Required in `nonce` mode, ignored in `static` mode. */
  readonly nonce?: string;
}

// `'unsafe-*'` keywords, bare schemes (`https:`, `data:`), and wildcards would defeat the policy;
// separators would inject directives. Additional sources must be exact, canonical (lowercase)
// origins.
const EXACT_ORIGIN = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i;
const NONCE_PATTERN = /^[A-Za-z0-9+/_-]{16,}={0,2}$/;

export function assertExactSource(directive: string, source: string): void {
  let valid = EXACT_ORIGIN.test(source);
  if (valid) {
    try {
      valid = new URL(source).origin === source;
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    throw new Error(
      `Invalid CSP source for ${directive}: additional sources must be exact http(s) origins without wildcards, paths, or keywords.`,
    );
  }
}

export function isValidNonce(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length <= 128 && NONCE_PATTERN.test(value);
}

/** A 128-bit nonce from the platform CSPRNG (Web Crypto, available in Node.js and the Proxy). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

function extra(config: SecurityConfig, directive: CspSourceDirective): string[] {
  const sources = config.additionalSources[directive] ?? [];
  for (const source of sources) assertExactSource(directive, source);
  return [...sources];
}

/** Ordered directives of the policy. */
export function buildCspDirectives({ config, nonce }: CspOptions): Array<[string, string[]]> {
  const scriptSources = ["'self'"];
  if (config.cspMode === "nonce") {
    if (!isValidNonce(nonce)) throw new Error("A valid nonce is required in nonce CSP mode.");
    scriptSources.push(`'nonce-${nonce}'`, "'strict-dynamic'");
  } else {
    // Prerendered HTML contains the framework's inline bootstrap scripts (and the theme script),
    // which cannot carry a per-request nonce. Every other directive stays strict.
    scriptSources.push("'unsafe-inline'");
  }
  // React uses eval() in development only, to rebuild server error stacks in the browser.
  if (config.isDevelopment) scriptSources.push("'unsafe-eval'");

  const directives: Array<[string, string[]]> = [
    ["default-src", ["'self'"]],
    ["script-src", [...scriptSources, ...extra(config, "script-src")]],
    // Server-rendered `style` attributes (Radix positioning, React style props) and runtime style
    // elements (Sonner, next-themes) need inline styles. Styles cannot execute script.
    ["style-src", ["'self'", "'unsafe-inline'", ...extra(config, "style-src")]],
    // `blob:` for local upload previews (`URL.createObjectURL`), `data:` for inline images.
    ["img-src", ["'self'", "data:", "blob:", ...extra(config, "img-src")]],
    ["font-src", ["'self'", ...extra(config, "font-src")]],
    ["connect-src", ["'self'", ...extra(config, "connect-src")]],
    ["media-src", ["'self'", ...extra(config, "media-src")]],
    ["frame-src", ["'self'", ...extra(config, "frame-src")]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'none'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];
  if (config.https) directives.push(["upgrade-insecure-requests", []]);
  if (config.reportUri !== undefined) {
    directives.push(["report-uri", [config.reportUri]], ["report-to", [CSP_REPORT_GROUP]]);
  }
  return directives;
}

export function serializeCsp(directives: ReadonlyArray<readonly [string, readonly string[]]>) {
  return directives
    .map(([name, sources]) => (sources.length === 0 ? name : `${name} ${sources.join(" ")}`))
    .join("; ");
}

export function buildContentSecurityPolicy(options: CspOptions): string {
  return serializeCsp(buildCspDirectives(options));
}

export function cspHeaderName(config: SecurityConfig): CspHeaderName {
  return config.reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
}
