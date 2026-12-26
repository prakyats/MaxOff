"use client";

import type { ReactNode } from "react";
import { useState, useSyncExternalStore } from "react";

import { cn } from "@/core/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/core/ui/primitives/sheet";

import { WindowPerson } from "./window-person";

const DESKTOP = "(min-width: 768px)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * A record's "Review" sheet (PRODUCT "Approvals": everything that needs thought opens a sheet):
 * a bottom sheet on a phone, a side sheet from `md` up. It registers with the overlay history
 * like every `Sheet` (ARCHITECTURE §14.2 a). A dialog opened from its actions is held by the
 * caller **next to** this sheet, which stays open underneath, so back closes the dialog, then
 * the sheet, then the screen.
 */
export function ReviewSheet({
  open,
  onOpenChange,
  onEscapeKeyDown,
  title,
  description,
  person,
  children,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs before Escape closes the sheet; `preventDefault` keeps it open (`Sheet`). */
  onEscapeKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  title: ReactNode;
  description?: ReactNode;
  /**
   * The team member the window is about: the name at its head, the title or (`under`) the line
   * under it, opens their page (`WindowPerson`). `held`: not while the window can't be left.
   */
  person?: { memberId: string; under?: boolean; held?: boolean } | undefined;
  children: ReactNode;
  actions?: ReactNode;
}) {
  // Only read while open (a tap), so the server's "bottom" never paints over a desktop.
  const side = useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(DESKTOP).matches ? "right" : "bottom"),
    () => "bottom" as const,
  );
  const bottom = side === "bottom";
  // On its way out it still says what it was about: its owner has let go of that already.
  const [said, setSaid] = useState(description);
  if (open && said !== description) setSaid(description);
  const under = open ? description : said;
  const [saidUnder, setSaidUnder] = useState<string | undefined>(undefined);
  const underPerson = person?.under ? person.memberId : undefined;
  if (open && saidUnder !== underPerson) setSaidUnder(underPerson);
  const named = (memberId: string | undefined, words: ReactNode) =>
    memberId && typeof words === "string" && words !== "" ? (
      <WindowPerson memberId={memberId} name={words} held={person?.held ?? false} />
    ) : (
      words
    );
  // And its foot keeps its room: without the buttons' own the body took it, and they dropped 24 px.
  const [footed, setFooted] = useState(Boolean(actions));
  if (open && footed !== Boolean(actions)) setFooted(Boolean(actions));
  const foot = open ? Boolean(actions) : footed;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        data-slot="review-sheet"
        {...(onEscapeKeyDown ? { onEscapeKeyDown } : {})}
        className={cn(
          "gap-4 overflow-y-auto",
          bottom && "rounded-t-sheet max-h-[85dvh] pb-[calc(1.5rem+var(--app-safe-bottom))]",
        )}
      >
        {bottom ? (
          <div
            aria-hidden
            className="bg-border pointer-events-none absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full"
          />
        ) : null}
        <SheetHeader className={cn("pr-12", bottom && "soft:pb-0 pt-3 pb-0")}>
          <SheetTitle>{named(person?.under ? undefined : person?.memberId, title)}</SheetTitle>
          <SheetDescription className={under ? undefined : "sr-only"}>
            {named(open ? underPerson : saidUnder, under) ?? "Details and actions"}
          </SheetDescription>
        </SheetHeader>
        <div
          data-slot="review-sheet-body"
          // Soft: the panel ends with what it holds, so without a foot the body keeps the edge clear.
          className={cn("px-(--sheet-p) text-sm", !foot && "soft:pb-(--sheet-p)")}
        >
          {children}
        </div>
        {/* Wraps onto a second row rather than spilling past the sheet's edge (the truncation
            rule: a long footer reflows, the last action stays rightmost). */}
        {actions ? (
          <div
            data-slot="review-sheet-actions"
            className="border-border soft:border-0 soft:pt-2 soft:pb-(--sheet-p) soft:gap-1.5 soft:[&_:is(a,button)]:h-11 soft:[&_:is(a,button)]:px-4 flex flex-col gap-2 border-t px-(--sheet-p) pt-4 md:flex-row md:flex-wrap md:justify-end"
          >
            {actions}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** A label and its value, one per line, the way every review sheet lists facts. */
export function ReviewFacts({ facts }: { facts: readonly { label: string; value: ReactNode }[] }) {
  return (
    <dl className="soft:grid soft:grid-cols-2 soft:gap-2 flex flex-col gap-3">
      {facts.map((fact) => (
        <div
          key={fact.label}
          // Beside its label while there is room for a few words, else under it: at very large text a
          // long name's "… chose" left its answer one letter wide (24 Dec 2026). In Soft each fact is
          // its own small tile, its answer under its label; an odd last one takes the whole line.
          className="soft:flex-col soft:flex-nowrap soft:justify-start soft:gap-0.5 soft:rounded-tile soft:bg-muted soft:px-3.5 soft:py-2.5 soft:last:odd:col-span-2 flex flex-wrap justify-between gap-x-4"
        >
          <dt className="text-muted-foreground soft:text-xs min-w-0 break-words">{fact.label}</dt>
          <dd className="soft:flex-none soft:text-left soft:font-medium min-w-0 flex-[1_1_4.5rem] text-right break-words">
            {fact.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
