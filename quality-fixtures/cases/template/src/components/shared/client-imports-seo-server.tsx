// expect: local/no-server-imports-in-client
"use client";

import { buildLocalizedMetadata } from "@/i18n/seo.server";

export const metadata = buildLocalizedMetadata;
