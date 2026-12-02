"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";

import type { NoteDay } from "../domain/notes";

/**
 * The note dialog's code (a form with two selects) loads when the dialog first opens, not with
 * the page: the strip on My Day and /today carries this button on a day off, and those routes
 * hold a first-load budget (ARCHITECTURE §3.1, `pnpm budget`).
 */
const ExtraWorkNoteDialog = dynamic(
  () => import("./extra-work-note-dialog").then((module) => module.ExtraWorkNoteDialog),
  { ssr: false },
);

/** A button that opens the note dialog, for the Extra work tab, the strip's day off and history rows. */
export function AddNoteButton({
  days,
  initialDate,
  label = "Add note",
  size = "default",
  variant = "secondary",
  place,
}: {
  days: NoteDay[];
  initialDate?: string;
  label?: string;
  size?: "default" | "sm";
  variant?: "secondary" | "strong";
  /** Where it sits, when a screen could draw it more than once (its held tap's name). */
  place?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Held before hydration (ARCHITECTURE §14.2 l): the button only opens the dialog, so a tap
          in the gap before React answers is kept and replayed once, never lost (main CI, 2 Dec). */}
      <Button
        variant={variant}
        size={size}
        onClick={() => setOpen(true)}
        type="button"
        ref={markLive}
        data-hold-tap={`add-note:${place ?? initialDate ?? "any"}`}
        data-slot="add-note"
      >
        {label}
      </Button>
      {open ? (
        <ExtraWorkNoteDialog days={days} initialDate={initialDate} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
