"use client";

import { FactRow } from "@/core/ui/composites/fact-row";
import { WorkRow } from "@/core/ui/composites/work-row";
import { Checkbox } from "@/core/ui/primitives/checkbox";

import { itemProgress } from "../domain/deliverable";
import { dueAlert } from "../domain/due-words";
import type { ItemStageView, ItemView } from "../domain/views";

import { GroupBar } from "./group-bar";
import { RowAction } from "./row-action";
import { SentBackNote } from "./sent-back-note";

/**
 * One deliverable on its project's page (6b.11; the calm Clients, owner 23 Dec 2026). **On a
 * client an Admin runs the Owner** reads a name, when it is due or how late, and how far it is
 * (`reading`), and why it was sent back; **whoever runs the client**, its Admin or the Owner, also has its date under the name,
 * why it was sent back, and its one next step in one tap ("Next: ‹stage›", Mark done once every stage is
 * ticked). A tap anywhere else opens its panel, where everything else is. A finished one is its name,
 * its state and the day it was planned for.
 *
 * **In Select mode** (6b.16 (e)) a tap ticks its checkbox instead (the box's label is stretched over the
 * row) and its own button steps aside: the bar does it.
 */
export function DeliverableRow({
  item,
  reading,
  selecting,
  selected,
  onToggle,
  waiting,
  canTick,
  ticking,
  onTick,
  onOpen,
  onMarkDone,
  error,
  first = false,
}: {
  item: ItemView;
  /** The first one whose every stage is ticked: its Mark done is the page's one green button. */
  first?: boolean;
  /** The Owner's row on a client somebody else runs: read at a glance, without a button. */
  reading: boolean;
  /** Select mode is on, and this row can be selected. */
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  /** Marked done and waiting for the server's list: faded, its action gone. */
  waiting: boolean;
  /** The viewer may tick and mark done now (`items.tick`, the project working and not held). */
  canTick: boolean;
  /** The stage whose tick is on its way: every row's button waits. */
  ticking: string | null;
  onTick: (stage: ItemStageView) => void;
  onOpen: () => void;
  onMarkDone: () => void;
  error: string | undefined;
}) {
  const open = item.state === "open";
  const data = { "data-item": item.id, "data-state": item.state } as const;
  const alert = dueAlert(item.due);
  const { done, total } = itemProgress(item);
  // "Done · planned 8 Oct": whether it was on time stays readable once it is finished.
  const finished = item.planDay ? `${item.stateLabel} · planned ${item.planDay}` : item.stateLabel;
  const sentBack = item.sentBack ? (
    <SentBackNote slot="item-row-sent-back" text={item.sentBack.text} />
  ) : null;
  if (!open || (reading && !selecting)) {
    return (
      <FactRow
        slot="item-row"
        tall={open}
        data={data}
        title={item.title}
        fact={open ? (alert ? undefined : (item.due.when ?? undefined)) : finished}
        alert={open ? alert : null}
        trailing={open ? <GroupBar item={item} /> : undefined}
        below={open ? sentBack : null}
        muted={!open}
        held={waiting}
        error={error}
        onOpen={onOpen}
        holdTap={`item:${item.id}`}
      />
    );
  }
  const meta = [item.due.when, item.carriedFrom].filter(Boolean);
  return (
    <WorkRow
      slot="item-row"
      data={data}
      title={item.title}
      meta={meta.join(" · ")}
      metaNarrow={[...meta, total > 0 ? `${done}/${total}` : null].filter(Boolean).join(" · ")}
      alert={alert}
      trailing={<GroupBar item={item} />}
      held={waiting}
      error={error}
      note={sentBack}
      {...(selecting
        ? {
            // A 44 px target around the box (§14.1), and the row's tap while selecting.
            lead: (
              <label
                data-slot="item-select"
                className="-ml-2 flex size-11 shrink-0 cursor-pointer items-center justify-center after:absolute after:inset-0 md:h-(--button-h)"
              >
                <Checkbox
                  aria-label={`Select ${item.title}`}
                  checked={selected}
                  disabled={waiting}
                  onCheckedChange={onToggle}
                  className="z-10"
                />
              </label>
            ),
            chevron: false,
          }
        : {
            onOpen,
            holdTap: `item:${item.id}`,
            action: canTick ? (
              <RowAction
                view={item}
                waiting={waiting}
                ticking={ticking}
                onTick={onTick}
                onMarkDone={onMarkDone}
                green={first}
              />
            ) : null,
          })}
    />
  );
}
