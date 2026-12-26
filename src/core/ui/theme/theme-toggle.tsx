"use client";

import { useState } from "react";

import { AfterPage } from "@/core/ui/lazy/after-page";
import { menuStandIn } from "@/core/ui/lazy/menu-stand-in";

import { ThemeMenuTrigger } from "./theme-menu-trigger";

const loadThemeMenu = () => import("./theme-menu").then((module) => module.ThemeMenu);

/**
 * Icon button that opens a Light / Dark / System menu. Safe to render on the server. The menu
 * itself is **loaded after the page** (6.0, the first-load diet; ARCHITECTURE §19): the top bar,
 * the More sheet and Me draw this, and the dropdown draws nothing until it is opened. Until it
 * arrives the same button stands in; a tap on it opens the menu as soon as the code is there.
 */
export function ThemeToggle({
  className,
  at = "bar",
}: {
  className?: string;
  /** Where it stands: Me has one beside the laptop's bar, and an early tap must find its own (`data-hold-tap`). */
  at?: "bar" | "me";
}) {
  const name = `theme-menu:${at}`;
  const [wanted, setWanted] = useState(false);
  return (
    <AfterPage
      load={loadThemeMenu}
      props={{ ...(className ? { className } : {}), name, defaultOpen: wanted }}
      fallback={
        <ThemeMenuTrigger
          className={className}
          // The press as Radix's trigger takes it (opens on pointerdown, its default prevented;
          // a click for the keyboard): `menuStandIn`.
          {...menuStandIn(name, () => setWanted(true))}
        />
      }
    />
  );
}
