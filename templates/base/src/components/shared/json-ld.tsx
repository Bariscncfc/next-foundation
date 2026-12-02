import { type JsonLd as JsonLdData, serializeJsonLd } from "@/lib/seo/structured-data";

type JsonLdProps = {
  data: JsonLdData | readonly JsonLdData[];
  /** Content Security Policy nonce, once a nonce-based CSP is configured. */
  nonce?: string;
};

/**
 * Renders structured data as `<script type="application/ld+json">` in a Server Component. The data
 * is serialized with `serializeJsonLd`, which escapes characters that could end the script element.
 * JSON-LD is not executed, so it works under a CSP without `unsafe-inline` for scripts.
 */
export function JsonLd({ data, nonce }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
