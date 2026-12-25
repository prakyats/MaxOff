"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";

import type { DeliverablesRequest } from "./deliverables-requests";
import type { MenuLayer } from "./project-menu-layers";
import { ProjectMenuTrigger } from "./project-menu-trigger";

/** What a pick opens: one of the menu's own layers, or something the page's list does. */
export type MenuEntry = { key: MenuLayer | DeliverablesRequest; label: string };

export type ProjectMenuDropdownProps = {
  /** The project's name (the button's label). */
  name: string;
  entries: readonly MenuEntry[];
  lifecycle: readonly MenuEntry[];
  onPick: (key: MenuEntry["key"]) => void;
  /** "Copy schedule as text"; null: not offered. */
  onCopySchedule: (() => void) | null;
  /** Asks for the code of the windows its lines lead to. */
  ahead: () => void;
  /** The stand-in was tapped before this code had arrived: open at once. */
  defaultOpen: boolean;
};

/**
 * The project's ⋯ dropdown behind `ProjectMenu`, which loads it after the page (ARCHITECTURE
 * §19): the Radix menu draws nothing until it is opened. Each pick opens its layer in
 * `ProjectMenu`, which holds them.
 */
export function ProjectMenuDropdown({
  name,
  entries,
  lifecycle,
  onPick,
  onCopySchedule,
  ahead,
  defaultOpen,
}: ProjectMenuDropdownProps) {
  return (
    <DropdownMenu ahead={ahead} defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild type="button" data-hold-tap="project-menu">
        <ProjectMenuTrigger name={name} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" title={name}>
        {entries.map((entry) => (
          <DropdownMenuItem key={entry.key} onSelect={() => onPick(entry.key)}>
            {entry.label}
          </DropdownMenuItem>
        ))}
        {onCopySchedule !== null ? (
          <DropdownMenuItem data-action="copy-schedule" onSelect={onCopySchedule}>
            Copy schedule as text
          </DropdownMenuItem>
        ) : null}
        {(entries.length > 0 || onCopySchedule !== null) && lifecycle.length > 0 ? (
          <DropdownMenuSeparator />
        ) : null}
        {lifecycle.map((entry) => (
          <DropdownMenuItem key={entry.key} onSelect={() => onPick(entry.key)}>
            {entry.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
