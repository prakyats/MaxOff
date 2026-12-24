"use client";

import { ChevronDownIcon } from "lucide-react";
import { type FocusEvent, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { cn } from "@/core/lib/utils";

import { LinkedText } from "./linked-text";

/** Whether a long brief folds, at a phone's width and at a laptop's (the page counts its lines). */
export type BriefFold = { phone: boolean; laptop: boolean };

/**
 * The brief's own words (the final task page, owner 22 Dec 2026). Whoever does the work reads all of
 * it (`fold` null). Whoever wrote it or only checks it sees the first four lines of a long one, and
 * **Show all** opens the rest in place: a view control, never a history step (ARCHITECTURE §14.2 d).
 * What folds is decided before the page is drawn, so nothing moves once it is in. A link further down
 * that the keyboard reaches opens it too: nobody is on a link they can't see.
 */
export function TaskBriefText({ text, fold }: { text: string; fold: BriefFold | null }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const folds = fold !== null && (fold.phone || fold.laptop);
  const openForLink = ({ currentTarget, target }: FocusEvent<HTMLElement>) => {
    // Chrome has already moved the folded text to the link by now; others move it after this.
    const moved = (currentTarget.firstElementChild?.scrollTop ?? 0) > 0;
    const below =
      target.getBoundingClientRect().bottom > currentTarget.getBoundingClientRect().bottom + 1;
    if (!moved && !below) return;
    setOpen(true);
    requestAnimationFrame(() => target.scrollIntoView({ block: "nearest" }));
  };
  return (
    <div ref={ref} className="min-w-0 scroll-mt-[calc(var(--app-top-bar-h)+4rem)] text-sm">
      <div id={id} onFocus={folds && !open ? openForLink : undefined}>
        <LinkedText
          text={text}
          slot="task-brief-text"
          className={cn(
            !open && fold?.phone && "max-md:line-clamp-4",
            !open && fold?.laptop && "md:line-clamp-4",
          )}
        />
      </div>
      {folds ? (
        <button
          type="button"
          data-slot="task-brief-more"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            // Drawn at once, so folding a long one from its foot leaves the reader at the brief.
            flushSync(() => setOpen(!open));
            if (open) ref.current?.scrollIntoView({ block: "nearest" });
          }}
          className={cn(
            "pressable text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 outline-none focus-visible:ring-2 md:min-h-(--button-h)",
            !fold.phone && "max-md:hidden",
            !fold.laptop && "md:hidden",
          )}
        >
          {open ? "Show less" : "Show all"}
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-4 transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
      ) : null}
    </div>
  );
}
