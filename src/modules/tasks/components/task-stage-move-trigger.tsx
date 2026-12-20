"use client";

import { MoreHorizontalIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { Button } from "@/core/ui/primitives/button";

/**
 * A stage's ⋯ button (Move up, Move down), drawn the same by the menu and by its stand-in until
 * the menu's code has arrived (`TaskStages`; ARCHITECTURE §19, the pattern of `TaskMenuTrigger`).
 */
export function StageMoveTrigger({
  name,
  ...props
}: ComponentProps<typeof Button> & { name: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 shrink-0"
      aria-label={`Move ${name}`}
      {...props}
      data-slot="task-stage-menu"
    >
      <MoreHorizontalIcon aria-hidden />
    </Button>
  );
}
