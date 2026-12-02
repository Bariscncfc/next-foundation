"use client";

import { CheckIcon, GlobeIcon, LoaderCircleIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type Locale, localeDefinitions, locales } from "@/i18n/config";
import { usePathname, useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

// Changing the locale remounts everything below `[locale]/layout.tsx`, including this trigger, so
// the menu cannot return focus to it. Set only in the browser, right before a switch; the next
// visible switcher to mount takes focus and clears it.
let restoreFocusAfterSwitch = false;

function requestFocusAfterSwitch() {
  restoreFocusAfterSwitch = true;
}

function takeFocusRequest(): boolean {
  const requested = restoreFocusAfterSwitch;
  restoreFocusAfterSwitch = false;
  return requested;
}

type LanguageSwitcherProps = {
  /** Show only the globe icon (the current language stays available to assistive technology). */
  compact?: boolean;
  className?: string;
};

/**
 * Switches the language of the current page. The pathname (with its dynamic segments), query
 * string, and fragment are kept; only the locale prefix changes, through a client-side navigation.
 * Query and fragment are read when an option is chosen, so the component needs no Suspense
 * boundary and never forces a static page into dynamic rendering.
 */
export function LanguageSwitcher({ compact = false, className }: LanguageSwitcherProps) {
  const t = useTranslations("common.languageSwitcher");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = localeDefinitions[locale];

  useEffect(() => {
    const trigger = triggerRef.current;
    if (trigger?.checkVisibility() && takeFocusRequest()) trigger.focus();
  }, []);

  function switchTo(next: Locale) {
    if (next === locale) return;
    const { search, hash } = window.location;
    requestFocusAfterSwitch();
    startTransition(() => {
      router.replace(`${pathname}${search}${hash}`, { locale: next, scroll: false });
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          variant="outline"
          size={compact ? "icon" : "default"}
          aria-label={isPending ? t("switching") : t("current", { language: current.nativeName })}
          aria-busy={isPending || undefined}
          className={cn(!compact && "gap-2", className)}
        >
          {isPending ? (
            <LoaderCircleIcon aria-hidden="true" className="animate-spin" />
          ) : (
            <GlobeIcon aria-hidden="true" />
          )}
          {compact ? null : <span lang={locale}>{current.nativeName}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t("label")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {locales.map((option) => (
          <DropdownMenuItem
            key={option}
            lang={option}
            disabled={isPending}
            aria-current={option === locale ? "true" : undefined}
            onSelect={() => switchTo(option)}
          >
            <CheckIcon
              aria-hidden="true"
              className={cn(option === locale ? "opacity-100" : "opacity-0")}
            />
            {localeDefinitions[option].nativeName}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
