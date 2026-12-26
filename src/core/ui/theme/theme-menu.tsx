"use client";

import { useTheme } from "next-themes";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";

import { ThemeMenuTrigger } from "./theme-menu-trigger";
import { THEME_OPTIONS } from "./theme-options";

/**
 * The Light / Dark / System menu behind `ThemeToggle`, which loads it after the page (6.0).
 * `defaultOpen`: the button was tapped before this code had arrived.
 */
export function ThemeMenu({
  className,
  name,
  defaultOpen = false,
}: {
  className?: string;
  /** The stand-in's own (`ThemeToggle`). */
  name: string;
  defaultOpen?: boolean;
}) {
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild type="button" data-hold-tap={name}>
        <ThemeMenuTrigger className={className} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
          {THEME_OPTIONS.map(({ value, label, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value} data-dismiss="">
              <Icon aria-hidden />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
