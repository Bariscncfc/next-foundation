// Design token checks for the canonical template's src/styles/globals.css:
//   - every required semantic token is defined for the light (:root) and dark (.dark) themes and is
//     exposed to Tailwind through `@theme inline`;
//   - WCAG 2.2 AA contrast: 4.5:1 for text pairs, 3:1 for form-control boundaries and focus rings,
//     including the sidebar tokens used by the dashboard layout.
//
// Colors are computed from the OKLCH values (OKLab -> linear sRGB, clamped to the sRGB gamut).
// Translucent colors are composited over their backdrop in gamma-encoded sRGB, as browsers do.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const cssPath = path.join(
  import.meta.dirname,
  "..",
  "modules",
  "ui",
  "files",
  "src",
  "styles",
  "globals.css",
);
const css = readFileSync(cssPath, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const surfaces = ["background", "card", "popover", "primary", "secondary", "accent", "muted"];
const feedback = ["destructive", "success", "warning", "info"];
const foregroundOf = (surface) =>
  surface === "background" ? "foreground" : `${surface}-foreground`;
const sidebarSurfaces = ["sidebar", "sidebar-primary", "sidebar-accent"];
const requiredColors = [
  ...[...surfaces, ...feedback].flatMap((name) => [name, foregroundOf(name)]),
  "border",
  "input",
  "ring",
  ...sidebarSurfaces.flatMap((name) => [name, `${name}-foreground`]),
  "sidebar-border",
  "sidebar-ring",
];

function block(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(match?.[1], `globals.css has no "${selector}" block`);
  return Object.fromEntries(
    [...match[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

const light = block(":root");
const dark = { ...light, ...block(".dark") };
const themeInline = block("@theme inline");

/** @returns {{ rgb: [number, number, number], alpha: number }} gamma-encoded sRGB in [0, 1] */
function parseOklch(value) {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(
    value,
  );
  assert.ok(match, `Unsupported color value "${value}" (expected oklch(L C H [/ alpha]))`);
  const [, l, c, h, a, percent] = match;
  const L = Number(l);
  const hue = (Number(h) * Math.PI) / 180;
  const A = Number(c) * Math.cos(hue);
  const B = Number(c) * Math.sin(hue);
  const lms = [
    L + 0.3963377774 * A + 0.2158037573 * B,
    L - 0.1055613458 * A - 0.0638541728 * B,
    L - 0.0894841775 * A - 1.291485548 * B,
  ].map((v) => v ** 3);
  const linear = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ];
  const encode = (v) => {
    const x = Math.min(1, Math.max(0, v));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  };
  const alpha = a === undefined ? 1 : Number(a) / (percent ? 100 : 1);
  return { rgb: linear.map(encode), alpha };
}

function over(foreground, backdrop) {
  return foreground.rgb.map((v, i) => v * foreground.alpha + backdrop[i] * (1 - foreground.alpha));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [themeName, tokens] of [
  ["light", light],
  ["dark", dark],
]) {
  const page = over(parseOklch(tokens.background), [1, 1, 1]);
  /** Resolves a token (optionally with an opacity modifier, as in `ring/50`) onto a backdrop. */
  const color = (name, backdrop = page, opacity = 1) => {
    const parsed = parseOklch(tokens[name]);
    return over({ rgb: parsed.rgb, alpha: parsed.alpha * opacity }, backdrop);
  };
  const expectContrast = (label, fg, bg, minimum) => {
    const ratio = contrast(fg, bg);
    assert.ok(
      ratio >= minimum,
      `${themeName}: ${label} contrast ${ratio.toFixed(2)}:1 is below ${minimum}:1`,
    );
  };

  test(`${themeName} theme defines every required semantic color token`, () => {
    const missing = requiredColors.filter((name) => tokens[name] === undefined);
    assert.deepEqual(missing, [], `${themeName}: missing tokens`);
  });

  test(`${themeName} theme: text pairs meet 4.5:1`, () => {
    for (const surface of surfaces) {
      const fg = foregroundOf(surface);
      const bg = color(surface);
      expectContrast(`${fg} on ${surface}`, color(fg, bg), bg, 4.5);
    }
    for (const surface of ["background", "muted", "card"]) {
      const bg = color(surface);
      expectContrast(`muted-foreground on ${surface}`, color("muted-foreground", bg), bg, 4.5);
    }
    for (const tone of feedback) {
      const solid = color(tone);
      expectContrast(
        `${tone}-foreground on ${tone}`,
        color(`${tone}-foreground`, solid),
        solid,
        4.5,
      );
      for (const surface of ["background", "card"]) {
        const bg = color(surface);
        expectContrast(`${tone} text on ${surface}`, color(tone, bg), bg, 4.5);
      }
      // Alert descriptions use `text-<tone>/90` on the card surface.
      const card = color("card");
      expectContrast(`${tone}/90 text on card`, color(tone, card, 0.9), card, 4.5);
      // Subtle badges and buttons use `text-<tone>` on `bg-<tone>/10` (light) or `/20` (dark),
      // one step stronger on hover.
      for (const opacity of themeName === "light" ? [0.1, 0.2] : [0.2, 0.3]) {
        const tint = color(tone, page, opacity);
        expectContrast(
          `${tone} text on ${tone}/${opacity * 100} tint`,
          color(tone, tint),
          tint,
          4.5,
        );
      }
    }
  });

  test(`${themeName} theme: control boundaries and focus indicators meet 3:1`, () => {
    for (const surface of ["background", "card"]) {
      const bg = color(surface);
      expectContrast(`input border on ${surface}`, color("input", bg), bg, 3);
      expectContrast(`ring on ${surface}`, color("ring", bg), bg, 3);
      // Components draw focus as `ring-ring/50` (3px) next to the surface.
      expectContrast(`ring/50 focus halo on ${surface}`, color("ring", bg, 0.5), bg, 3);
    }
    expectContrast("primary fill on background", color("primary"), page, 3);
  });

  test(`${themeName} theme: sidebar tokens meet 4.5:1 (text) and 3:1 (focus)`, () => {
    for (const surface of sidebarSurfaces) {
      const bg = color(surface);
      expectContrast(
        `${surface}-foreground on ${surface}`,
        color(`${surface}-foreground`, bg),
        bg,
        4.5,
      );
    }
    const sidebar = color("sidebar");
    // Group labels use `text-sidebar-foreground/70`.
    expectContrast(
      "sidebar-foreground/70 on sidebar",
      color("sidebar-foreground", sidebar, 0.7),
      sidebar,
      4.5,
    );
    // Menu buttons draw focus as a 2px `ring-sidebar-ring`, also on the active (accent) item.
    for (const surface of ["sidebar", "sidebar-accent"]) {
      const bg = color(surface);
      expectContrast(`sidebar-ring on ${surface}`, color("sidebar-ring", bg), bg, 3);
    }
  });
}

test("@theme inline exposes every semantic color token to Tailwind", () => {
  const unmapped = requiredColors.filter(
    (name) => themeInline[`color-${name}`] !== `var(--${name})`,
  );
  assert.deepEqual(unmapped, [], "tokens without a matching --color-* entry in @theme inline");
});
