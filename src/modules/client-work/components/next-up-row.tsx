"use client";

import { useState } from "react";

import { cn } from "@/core/lib/utils";
import { ErrorText } from "@/core/ui/composites/error-text";
import { ProgressBar } from "@/core/ui/progress/segmented-meter";

import { itemMeter } from "../domain/progress";

import { ItemSheet, type ItemPermissions } from "./item-sheet";
import { PlannedWords } from "./planned-words";
import { tickWithUndo } from "./tick-with-undo";
import { RowAction, type TodayItem } from "./today-client-work";
import { MARK_DONE_URL, useUndoSends } from "./use-undo-sends";

/**
 * A project's **next deliverable** under its row on the client Overview (owner 17 Dec 2026, the
 * revised Overview): the project's open deliverable with the earliest planned date (undated ones
 * after the dated ones), its planned words and stages in miniature, and the same one quiet action
 * as Today's Client work rows: **Next: ‹stage›** (a one-tap tick with Undo) while stages are left,
 * then **Mark done** with its 6-second Undo. A tap on it opens the item sheet, which offers the
 * project. No new rule: the actions are Today's and the project page's.
 */
export function NextUpRow({
  item,
  permissions,
}: {
  item: TodayItem;
  permissions: ItemPermissions;
}) {
  const [open, setOpen] = useState(false);
  const [ticking, setTicking] = useState<string | null>(null);
  const { held, errors, start } = useUndoSends({
    url: MARK_DONE_URL,
    body: (id) => ({ id }),
    said: (title) => `Marked ${title} done`,
    notDone: "It was not marked done.",
    tooLate: "Undo came too late: it was marked done.",
    toastKey: "item-done",
  });
  const { view } = item;
  const waiting = held.has(view.id);
  const meter = itemMeter(view);
  return (
    <div
      data-slot="project-next-up"
      data-held={waiting ? "" : undefined}
      className={cn(
        "border-border bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-2 transition-opacity",
        waiting && "opacity-50",
      )}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="pressable-row flex min-h-11 min-w-0 flex-[1_1_8rem] flex-col justify-center gap-0.5 text-left"
        data-slot="project-next-open"
      >
        <span className="text-sm font-medium break-words">{view.title}</span>
        <span className="text-muted-foreground text-xs break-words">
          {view.planned ? <PlannedWords planned={view.planned} /> : "No date"}
        </span>
        {meter.total > 0 ? (
          <span className="mt-0.5 flex items-center gap-2 text-xs">
            <ProgressBar
              counts={meter}
              label={`Stages ${meter.done} of ${meter.total} ticked`}
              slot="project-next-meter"
              className="w-20 shrink-0"
            />
            <span className="text-muted-foreground tabular-nums">
              {meter.done}/{meter.total}
            </span>
          </span>
        ) : null}
      </button>
      {permissions.tick ? (
        <RowAction
          view={view}
          waiting={waiting}
          ticking={ticking}
          onTick={(stage) => void tickWithUndo(stage, true, view.title, setTicking)}
          onMarkDone={() => start(view.id, view.title)}
        />
      ) : null}
      {errors[view.id] ? <ErrorText className="basis-full">{errors[view.id]}</ErrorText> : null}
      {open ? (
        <ItemSheet
          item={view}
          permissions={permissions}
          open
          onOpenChange={(next) => (next ? null : setOpen(false))}
          onMarkDone={(done) => start(done.id, done.title)}
          projectHref={item.href}
        />
      ) : null}
    </div>
  );
}
