"use client";

import { CalendarPlusIcon, ChevronRightIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { Button } from "@/core/ui/primitives/button";

import { dateCardTitle, deliverablesWords, type UndatedClient } from "../domain/dates";
import type { DateRow } from "./set-dates-dialog";

// Mounted while open: its code loads on the first tap (ARCHITECTURE §19).
const SetDatesDialog = dynamic(
  () => import("./set-dates-dialog").then((module) => module.SetDatesDialog),
  { ssr: false },
);

/** The address a dates notice opens (`deliverables_need_dates`): Today with Set dates open. */
const OPEN_PARAM = "dates";

/**
 * Admin Today's **"Date N deliverables"** card (v3.16 "Dates first", owner 17 Dec 2026): at the
 * top while any deliverable of a client the Admin runs has no planned date, one line per client;
 * a line opens Set dates for that client's, "Set dates" for all of them. Gone once none are left.
 * The 08:00 notice opens Today with `?dates=1`: Set dates opens for all of them and the address
 * drops the flag (replaced, never history: §14.2), so back closes the dialog and stays on Today.
 */
export function DatesCard({
  clients,
  openOnArrival = false,
}: {
  clients: readonly UndatedClient[];
  /** The page was opened from the dates notice (`?dates=1`): Set dates starts open. */
  openOnArrival?: boolean;
}) {
  const all = clients.flatMap((client) => client.items);
  const total = all.length;
  const rowsOf = (items: UndatedClient["items"]): DateRow[] =>
    items.map((item) => ({
      id: item.itemId,
      title: item.title,
      where: `${item.projectName} · ${item.clientName}`,
    }));
  const [open, setOpen] = useState<readonly DateRow[] | null>(() =>
    openOnArrival && total > 0 ? rowsOf(all) : null,
  );

  // The notice's flag leaves the address once read (replaced, never history: §14.2).
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(OPEN_PARAM)) return;
    url.searchParams.delete(OPEN_PARAM);
    replaceViewAddress(`${url.pathname}${url.search}${url.hash}`);
  }, []);

  return (
    <>
      {total > 0 ? (
        <section
          aria-labelledby="today-dates-title"
          data-slot="today-dates-card"
          className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-2 rounded-lg border p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 id="today-dates-title" className="flex items-center gap-2 text-sm font-semibold">
              <CalendarPlusIcon className="text-attention size-4 shrink-0" aria-hidden />
              {dateCardTitle(total)}
            </h2>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() => setOpen(rowsOf(all))}
              data-slot="today-dates-all"
            >
              Set dates
            </Button>
          </div>
          <p className="text-muted-foreground -mt-1 text-xs break-words">
            Give each a planned date so it counts as on track.
          </p>
          <ul className="divide-border -mx-1 flex min-w-0 flex-col divide-y">
            {clients.map((client) => (
              <li key={client.clientId}>
                <button
                  type="button"
                  className="pressable hover:bg-muted flex min-h-11 w-full min-w-0 items-center gap-3 rounded-md px-1 text-left text-sm"
                  onClick={() => setOpen(rowsOf(client.items))}
                  data-slot="today-dates-client"
                >
                  <span className="min-w-0 flex-1 break-words">{client.clientName}</span>
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {deliverablesWords(client.items.length)}
                  </span>
                  <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {open ? (
        <SetDatesDialog rows={open} slot="today-set-dates" onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}
