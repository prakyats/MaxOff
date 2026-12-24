"use client";

import { MoreHorizontalIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "@/core/ui/primitives/button";

/**
 * The task page's ⋯ button, drawn the same by the menu (as Radix's trigger,
 * `task-menu-dropdown.tsx`) and by its stand-in until the menu's code has arrived (`TaskMenu`;
 * ARCHITECTURE §19, the pattern of `ProjectMenuTrigger`).
 */
export function TaskMenuTrigger(props: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Task actions"
      className="size-11 md:size-(--button-h)"
      {...props}
      // After the spread: Radix's trigger passes its own `data-slot`, and this one is the button's.
      data-slot="task-menu"
    >
      <MoreHorizontalIcon aria-hidden />
    </Button>
  );
}
