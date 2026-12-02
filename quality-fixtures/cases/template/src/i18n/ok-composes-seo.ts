// expect: clean
import { absoluteUrl } from "@/lib/seo/urls";

import { defaultLocale } from "./config";
import { localizePathname } from "./paths";

export const homeUrl = absoluteUrl("https://example.com", localizePathname("/", defaultLocale));
