"use client";

import { type FocusEvent, type RefObject, useEffect, useRef, useState } from "react";

import { LeaveQuestion } from "@/core/ui/composites/leave-question";

type TextField = HTMLInputElement | HTMLTextAreaElement;

/** Not typed in: a choice is made again with a tap, and a file is the form's to report (`holds`). */
const CHOICES = ["checkbox", "radio", "file"];

function isTextField(node: EventTarget): node is TextField {
  return (
    node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLInputElement && !CHOICES.includes(node.type))
  );
}

export type DraftGuard = {
  /** The question is up: for the form's `Dialog`, which lets it be the layer back answers. */
  asking: boolean;
  /** Every way out of the form but its commit: closes it, or asks first. */
  requestClose: () => void;
  keepEditing: () => void;
  discard: () => void;
  /** What was typed is saved and the form stays for the next one ("Add several"): it starts anew. */
  startAnew: () => void;
  /** See `useDraftGuard`. */
  unanswered: boolean;
  /** For the form's `DialogContent`: notes what each field said when the person came to it. */
  fields: { onFocusCapture: (event: FocusEvent) => void };
};

/**
 * A form that never loses typed words silently (ARCHITECTURE §14.2 f, v7.0). With nothing typed,
 * back, ✕, Cancel and a tap outside close it at once; with something typed they ask first
 * (`DiscardDraft`). **The form stays as it is under the question**, so "Keep editing" finds all of
 * it: the words, and after a lost answer its Retry and its request key, without which a second try
 * could make a second one.
 *
 * What was typed is read from the fields when it is asked, so a form with its state in its own
 * parts needs nothing more, and a field put back to what it said is no change.
 */
export function useDraftGuard({
  busy,
  close,
  holds = false,
  saved = false,
  unanswered = false,
}: {
  /** The form's request is on its way: nothing closes it. A form in a part of its own says so by a ref (`useAction`'s `onSending`). */
  busy: boolean | RefObject<boolean>;
  close: () => void;
  /** It holds something besides words: a photo just taken. */
  holds?: boolean;
  /** Its words are saved, and it closes on the way elsewhere (`closeOverlaysThen`). */
  saved?: boolean;
  /**
   * Its last send got no answer (`ActionState.unanswered`): it may be saved. The form then always asks,
   * the question says so, and closing it reads the screen again, so the list shows what there is.
   */
  unanswered?: boolean;
}): DraftGuard {
  const [asking, setAsking] = useState(false);
  const said = useRef(new Map<TextField, string>());
  // From "Discard" until the form is gone. The question's own close comes a moment before the
  // form's then (`ConfirmDialog` closes itself after an await): taken for "Keep editing", it made
  // the form the layer again, and left its history entry behind for the next back.
  const leaving = useRef(false);
  // Once the emptied fields are on the page: what they say now is where the next one starts. (Not
  // forgotten: the one the person is in gets no new focus.)
  const [starts, setStarts] = useState(0);
  useEffect(() => {
    for (const field of said.current.keys()) said.current.set(field, field.value);
  }, [starts]);
  return {
    asking,
    requestClose: () => {
      if (typeof busy === "boolean" ? busy : busy.current) return;
      leaving.current = false;
      const typed = [...said.current].some(
        ([field, before]) => field.isConnected && field.value !== before,
      );
      if ((holds || typed || unanswered) && !saved) setAsking(true);
      else close();
    },
    keepEditing: () => {
      if (!leaving.current) setAsking(false);
    },
    discard: () => {
      leaving.current = true;
      setAsking(false);
      close();
    },
    startAnew: () => setStarts((now) => now + 1),
    unanswered,
    fields: {
      onFocusCapture: ({ target }) => {
        if (isTextField(target) && !said.current.has(target))
          said.current.set(target, target.value);
      },
    },
  };
}

/** The question over the form: "Discard this claim?", Keep editing or Discard claim. */
export function DiscardDraft({
  guard,
  what,
  description = "What you typed has not been sent.",
  sendAgain = true,
}: {
  guard: DraftGuard;
  /** What the form makes or changes: "claim", "leave request", "change". */
  what: string;
  description?: string;
  /** See `mayBeSavedWords`. */
  sendAgain?: boolean;
}) {
  return (
    <LeaveQuestion
      open={guard.asking}
      onKeep={guard.keepEditing}
      onLeave={guard.discard}
      unanswered={guard.unanswered}
      sendAgain={sendAgain}
      title={`Discard this ${what}?`}
      description={description}
      confirmLabel={`Discard ${what}`}
    />
  );
}
