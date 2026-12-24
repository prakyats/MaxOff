"use client";

import { type ReactNode, useState } from "react";

import { ListRows } from "@/core/ui/composites/list-row";
import { WorkRow } from "@/core/ui/composites/work-row";

import { dueAlert } from "../domain/due-words";
import type { ItemView } from "../domain/views";

import { RowAction } from "./row-action";
import { tickWithUndo } from "./tick-with-undo";
import { MARK_DONE_URL, useUndoSends } from "./use-undo-sends";

export type ClientWorkItem = {
  view: ItemView;
  /** Where it belongs: "Monthly reels", "Monthly reels · November". */
  where: string;
  /** The deliverable on its project's page. */
  href: string;
};

/**
 * The deliverables of a client for whoever runs it, its Admin or the Owner (the calm Clients, owner
 * 23 Dec 2026): the name, when and where it
 * belongs, how late it is, and **its one next step in one tap**, as on Today: "Next: ‹stage›" ticks it
 * with Undo, and once every stage is ticked a neutral Mark done with its six seconds of Undo. A tap on
 * the row opens the deliverable on its project's page. `more` is the list's last row ("All 7 open").
 */
export function ClientWorkRows({
  items,
  canTick,
  more = null,
}: {
  items: readonly ClientWorkItem[];
  canTick: boolean;
  /** An `<li>` drawn by the page (`MoreRow`). */
  more?: ReactNode;
}) {
  // The Next tick on its way (N5): every row's button waits.
  const [ticking, setTicking] = useState<string | null>(null);
  const { held, errors, start } = useUndoSends({
    url: MARK_DONE_URL,
    body: (id) => ({ id }),
    said: (title) => `Marked ${title} done`,
    notDone: "It was not marked done.",
    tooLate: "Undo came too late: it was marked done.",
    toastKey: "item-done",
    // Only open ones are listed.
    settled: (id) => !items.some(({ view }) => view.id === id),
  });
  return (
    <ListRows label="Deliverables" slot="client-deliverable-rows">
      {items.map(({ view, where, href }) => {
        const waiting = held.has(view.id);
        return (
          <WorkRow
            key={view.id}
            slot="client-deliverable"
            data={{ "data-item": view.id }}
            href={href}
            title={view.title}
            meta={[
              view.due.when,
              where,
              // How far it is, in stages (as on its project's page).
              view.stages.length > 0
                ? `${view.stages.filter((stage) => stage.done).length}/${view.stages.length}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            alert={dueAlert(view.due)}
            chevron={false}
            held={waiting}
            error={errors[view.id]}
            action={
              canTick ? (
                <RowAction
                  view={view}
                  waiting={waiting}
                  ticking={ticking}
                  onTick={(stage) => void tickWithUndo(stage, true, view.title, setTicking)}
                  onMarkDone={() => start(view.id, view.title)}
                />
              ) : null
            }
          />
        );
      })}
      {more}
    </ListRows>
  );
}
