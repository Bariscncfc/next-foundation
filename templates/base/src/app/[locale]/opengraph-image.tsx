import { ImageResponse } from "next/og";

import { siteConfig } from "@/config/site";
import { locales } from "@/i18n/config";

export const alt = siteConfig.name;
export const size = siteConfig.ogImage;
export const contentType = "image/png";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

// Prerendered per locale at build time with the built-in font only: no network font fetches. It
// shows the site name alone so it never depends on glyph coverage for translated text. Replace it
// with brand artwork (a static `opengraph-image.png` works too).
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0a0a0a",
        color: "#fafafa",
        fontSize: 96,
        fontWeight: 600,
        letterSpacing: "-0.02em",
      }}
    >
      {siteConfig.name}
    </div>,
    size,
  );
}
