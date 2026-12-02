import { hasLocale, IntlErrorCode } from "next-intl";
import { getRequestConfig } from "next-intl/server";

import { defaultLocale, defaultTimeZone } from "./config";
import { formats } from "./formats";
import { loadMessages, mergeMessages } from "./messages";
import { routing } from "./routing";

const isProduction = process.env.NODE_ENV === "production";

// Request-scoped configuration for Server Components, metadata, and server actions. next-intl
// calls it once per request (and once per locale during static generation); nothing here is
// shared between requests.
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const messages = await loadMessages(locale);

  return {
    locale,
    timeZone: defaultTimeZone,
    formats,
    // Production fallback: a key missing in this locale shows the default-locale text. Development
    // keeps the gap visible (see `onError`), and the i18n tests fail CI on any key mismatch.
    messages:
      isProduction && locale !== defaultLocale
        ? mergeMessages(await loadMessages(defaultLocale), messages)
        : messages,
    onError(error) {
      if (!isProduction && error.code === IntlErrorCode.MISSING_MESSAGE) throw error;
      console.error(`[i18n] ${error.code}: ${error.originalMessage ?? error.message}`);
    },
  };
});
