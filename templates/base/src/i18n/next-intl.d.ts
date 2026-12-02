import type { Locale } from "./config";
import type { formats } from "./formats";
import type { Messages } from "./messages";

// Types every `useTranslations` / `getTranslations` key, `useLocale` value, and named format.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: Messages;
    Formats: typeof formats;
  }
}
