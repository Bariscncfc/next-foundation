// Re-exports the Next.js Web Vitals hook so application code depends on a stable local contract.
// Prefer `WebVitalsReporter` in the locale layout over calling this hook from feature components.
"use client";

export { useReportWebVitals } from "next/web-vitals";
