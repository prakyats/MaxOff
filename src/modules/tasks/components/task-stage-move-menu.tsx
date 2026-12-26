"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/core/ui/primitives/dropdown-menu";
import { ReorderMenuItems } from "@/core/ui/reorder/reorder-menu";
import type { Reorder } from "@/core/ui/reorder/use-reorder";

import { StageMoveTrigger } from "./task-stage-move-trigger";

export type StageMoveMenuProps = {
  name: string;
  disabled: boolean;
  reorder: Reorder;
  index: number;
  /** The stand-in was tapped before this code had arrived: open at once. */
  defaultOpen: boolean;
};

/** The stage's ⋯ menu itself, loaded after the page by `TaskStages` (the Radix menu). */
export function StageMoveMenu({ name, disabled, reorder, index, defaultOpen }: StageMoveMenuProps) {
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild type="button" data-hold-tap={`stage-menu:${index}`}>
        <StageMoveTrigger name={name} disabled={disabled} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48" title={name}>
        <ReorderMenuItems reorder={reorder} index={index} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
