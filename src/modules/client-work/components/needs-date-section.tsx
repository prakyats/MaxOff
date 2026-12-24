"use client";

import { PlusIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "@/core/ui/primitives/button";

import type { DateRow } from "./set-dates-dialog";

// Mounted while open: its code loads on the first tap (ARCHITECTURE §19).
const SetDatesDialog = dynamic(
  () => import("./set-dates-dialog").then((module) => module.SetDatesDialog),
  { ssr: false },
);

/**
 * A project page's **"Needs a date"** (v3.16 "Dates first", owner 17 Dec 2026): first above the
 * deliverables, the shown cycle's deliverables with no planned date (`needsDate`, the reports' one
 * truth), each with an outlined **+ Date** that opens Set dates for that one. Gone once each has a
 * date. Only for whoever runs the client (its Admin; the Owner on the
 * clients they run: elsewhere the Owner's row says "No date"), never while the project is held.
 */
export function NeedsDateSection({ rows }: { rows: readonly DateRow[] }) {
  const [open, setOpen] = useState<DateRow | null>(null);
  if (rows.length === 0) return null;
  return (
    <section
      aria-labelledby="project-needs-date-title"
      data-slot="project-needs-date"
      className="flex min-w-0 flex-col gap-2"
    >
      <h2 id="project-needs-date-title" className="text-group font-medium">
        Needs a date <span className="text-muted-foreground font-normal">· {rows.length}</span>
      </h2>
      <ul className="border-border bg-card shadow-raised divide-border flex min-w-0 flex-col divide-y rounded-lg border">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex min-h-14 min-w-0 items-center gap-3 px-4 py-2"
            data-slot="project-needs-date-row"
          >
            <span className="min-w-0 flex-1 text-sm break-words">{row.title}</span>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11 shrink-0"
              aria-label={`Add a date to ${row.title}`}
              onClick={() => setOpen(row)}
              data-slot="project-needs-date-add"
            >
              <PlusIcon aria-hidden />
              Date
            </Button>
          </li>
        ))}
      </ul>
      {open ? (
        <SetDatesDialog rows={[open]} slot="project-set-dates" onClose={() => setOpen(null)} />
      ) : null}
    </section>
  );
}
