"use client";

import { Fragment } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";

import { TaskMenuTrigger } from "./task-menu-trigger";

export type TaskMenuPick =
  "done" | "takeOver" | "edit" | "stage" | "approver" | "reopen" | "hold" | "resume" | "cancel";

export type TaskMenuEntry = {
  key: TaskMenuPick;
  label: string;
  /** A line above it (between the work and the managing, and before Cancel). */
  separated?: boolean;
  destructive?: boolean;
  /** The item's `data-action`, for the specs. */
  action?: string;
};

export type TaskMenuDropdownProps = {
  /** The task's title (the menu's sheet title on a phone). */
  title: string;
  entries: readonly TaskMenuEntry[];
  onPick: (key: TaskMenuPick) => void;
  /** The menu is opening by a tap here (the stand-in says so itself). */
  onOpen: () => void;
  /** Asks for the code of the windows its lines lead to. */
  ahead: () => void;
  /** The stand-in was tapped before this code had arrived: open at once. */
  defaultOpen: boolean;
};

/**
 * The task page's ⋯ dropdown behind `TaskMenu`, which loads it after the page (ARCHITECTURE §19;
 * it freed the route's first load for later work, the advisor's standing item of Dec 2026): the
 * Radix menu draws nothing until it is opened. Each pick hands off to `TaskMenu`, which holds the
 * dialogs.
 */
export function TaskMenuDropdown({
  title,
  entries,
  onPick,
  onOpen,
  ahead,
  defaultOpen,
}: TaskMenuDropdownProps) {
  return (
    <DropdownMenu
      ahead={ahead}
      defaultOpen={defaultOpen}
      onOpenChange={(open) => {
        if (open) onOpen();
      }}
    >
      <DropdownMenuTrigger asChild type="button" data-hold-tap="task-menu">
        <TaskMenuTrigger />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48" title={title}>
        {entries.map((entry) => (
          <Fragment key={entry.key}>
            {entry.separated ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              data-action={entry.action}
              variant={entry.destructive ? "destructive" : "default"}
              onSelect={() => onPick(entry.key)}
            >
              {entry.label}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
