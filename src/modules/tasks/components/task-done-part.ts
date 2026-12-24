"use client";

import { tapPart } from "@/core/ui/lazy/tap-part";

/**
 * The Done sheet's code loads on its first open or as the ⋯ that offers it opens, not with the page (4B review
 * S12); once loaded it stays mounted, so a note typed before a back is still there on the next open.
 */
export const DoneDialog = tapPart(() =>
  import("./task-done-dialog").then((module) => module.DoneDialog),
);
