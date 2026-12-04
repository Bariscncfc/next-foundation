"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const themes = [
  { value: "light", icon: SunIcon },
  { value: "dark", icon: MoonIcon },
  { value: "system", icon: MonitorIcon },
] as const;

export type ThemeSwitcherLabels = {
  /** Accessible name of the menu button. */
  trigger: string;
  title: string;
  light: string;
  dark: string;
  system: string;
};

const defaultLabels: ThemeSwitcherLabels = {
  trigger: "Change theme",
  title: "Theme",
  light: "Light",
  dark: "Dark",
  system: "System",
};

/**
 * Theme menu (Light / Dark / System). The trigger renders identically on the server and the
 * client: the visible icon is chosen by CSS from the class next-themes sets on <html>, and the
 * selected option is only read when the menu opens, so there is no hydration mismatch.
 */
export function ThemeSwitcher({ labels }: { labels?: Partial<ThemeSwitcherLabels> }) {
  const { theme, setTheme } = useTheme();
  const text = { ...defaultLabels, ...labels };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label={text.trigger}>
          <SunIcon aria-hidden="true" className="dark:hidden" />
          <MoonIcon aria-hidden="true" className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{text.title}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
          {themes.map(({ value, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <Icon aria-hidden="true" />
              {text[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
