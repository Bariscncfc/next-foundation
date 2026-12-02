// Messages for `app/global-error.tsx`, which replaces the whole document when the locale layout
// fails: no next-intl provider, request configuration, or loaded catalog exists then. The few
// strings it needs are bundled for every locale (a few hundred bytes each).
import enCommon from "../../messages/en/common.json";
import enErrors from "../../messages/en/errors.json";
import trCommon from "../../messages/tr/common.json";
import trErrors from "../../messages/tr/errors.json";
import { defaultLocale, type Locale } from "./config";
import { splitLocaleFromPathname } from "./paths";

export interface GlobalErrorMessages {
  readonly documentTitle: string;
  readonly title: string;
  readonly description: string;
  readonly reference: string;
  readonly retry: string;
}

function pick(errors: typeof enErrors, common: typeof enCommon): GlobalErrorMessages {
  return {
    documentTitle: errors.global.documentTitle,
    title: errors.generic.title,
    description: errors.global.description,
    reference: errors.generic.reference,
    retry: common.actions.retry,
  };
}

const messages: Readonly<Record<Locale, GlobalErrorMessages>> = {
  en: pick(enErrors, enCommon),
  tr: pick(trErrors, trCommon),
};

/** The locale of the current URL (`/tr/...`), else the default locale, with its messages. */
export function globalErrorMessagesFor(pathname: string | null): {
  readonly locale: Locale;
  readonly messages: GlobalErrorMessages;
} {
  const locale = splitLocaleFromPathname(pathname ?? "/").locale ?? defaultLocale;
  return { locale, messages: messages[locale] };
}
