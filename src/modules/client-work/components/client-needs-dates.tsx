"use client";

import { CalendarPlusIcon, PlusIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";

import { ListRow, ListRows } from "@/core/ui/composites/list-row";
import { StatusBadge } from "@/core/ui/composites/status-badge";
import { Button } from "@/core/ui/primitives/button";

import { needDateTitle } from "../domain/dates";
import type { DateRow } from "./set-dates-dialog";

// Mounted while open: its code loads on the first tap (ARCHITECTURE §19).
const SetDatesDialog = dynamic(
  () => import("./set-dates-dialog").then((module) => module.SetDatesDialog),
  { ssr: false },
);

/** How many rows show before "n more" (the approved drawing: the oldest three). */
const SHOWN = 3;

/** One undated deliverable: its title and "Monthly reels · waiting 6 days". */
export type NeedsDateRow = DateRow & { meta: string };

/**
 * The client Overview's **"N deliverables need a date"** (v3.16 "Dates first", the markup approved
 * on 17 Dec 2026): the longest undated three, each with No date and **+ Date** (Set dates for that
 * one), then "n more" and **Set dates** for all of them. Gone once each has a date. The client's
 * Admin sees it first; the Owner only on a client he runs, under the summary.
 */
export function ClientNeedsDates({ rows }: { rows: readonly NeedsDateRow[] }) {
  const [open, setOpen] = useState<readonly DateRow[] | null>(null);
  const count = rows.length;
  if (count === 0) return null;
  const title = needDateTitle(count);
  const all = rows.map(({ id, title: name, meta }) => ({ id, title: name, where: meta }));
  return (
    <section
      aria-labelledby="client-needs-dates-title"
      data-slot="client-needs-dates"
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="client-needs-dates-title" className="text-group font-medium">
          {title}
        </h2>
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          onClick={() => setOpen(all)}
          data-slot="client-needs-dates-set"
        >
          <CalendarPlusIcon aria-hidden />
          Set dates
        </Button>
      </div>
      <p
        className="text-muted-foreground -mt-1 text-xs break-words"
        data-slot="client-needs-dates-hint"
      >
        Reports count them as No date until each one has a planned date.
      </p>
      <ListRows
        label={title}
        slot="client-needs-dates-rows"
        className="border-l-attention border-l-4"
      >
        {rows.slice(0, SHOWN).map((row) => (
          <ListRow
            key={row.id}
            slot="client-needs-dates-item"
            title={row.title}
            meta={row.meta}
            actionsAcross
            chips={<StatusBadge status="no_date" tone="attention" label="No date" />}
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={`Set a date for ${row.title}`}
                onClick={() => setOpen([{ id: row.id, title: row.title, where: row.meta }])}
              >
                <PlusIcon aria-hidden />
                Date
              </Button>
            }
          />
        ))}
        {count > SHOWN ? (
          <ListRow
            slot="client-needs-dates-more"
            onOpen={() => setOpen(all)}
            openLabel={`Set dates for all ${count}`}
            title={<span className="text-muted-foreground font-normal">{count - SHOWN} more</span>}
          />
        ) : null}
      </ListRows>
      {open ? (
        <SetDatesDialog rows={open} slot="client-set-dates" onClose={() => setOpen(null)} />
      ) : null}
    </section>
  );
}
