"use client";

import { tapPart } from "@/core/ui/lazy/tap-part";

/** Add deliverable's window, from the list's own button or the project's ⋯ (ARCHITECTURE §19). */
export const AddItemDialog = tapPart(() =>
  import("./add-item-dialog").then((module) => module.AddItemDialog),
);
