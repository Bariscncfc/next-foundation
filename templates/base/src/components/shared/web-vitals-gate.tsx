"use client";

import dynamic from "next/dynamic";

const WebVitalsReporter = dynamic(
  () =>
    import("@/components/shared/web-vitals-reporter").then((module) => module.WebVitalsReporter),
  { ssr: false },
);

/**
 * Mounts the Web Vitals reporter only when `NEXT_PUBLIC_WEB_VITALS=true`. The reporter loads in a
 * separate async chunk so the default client bundle stays unchanged when vitals are off.
 */
export function WebVitalsGate() {
  if (process.env.NEXT_PUBLIC_WEB_VITALS !== "true") return null;
  return <WebVitalsReporter />;
}
