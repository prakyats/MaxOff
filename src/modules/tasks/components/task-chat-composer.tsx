"use client";

import { SendHorizontalIcon } from "lucide-react";
import { type RefObject, useId, useLayoutEffect, useRef, useState } from "react";

import { ActionStatus } from "@/core/ui/action/action-status";
import { ErrorText } from "@/core/ui/composites/error-text";
import { keyIntent } from "@/core/ui/keyboard/keys";
import { finePointer, useFinePointer } from "@/core/ui/keyboard/pointer";
import { Button } from "@/core/ui/primitives/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/core/ui/primitives/select";
import { Textarea } from "@/core/ui/primitives/textarea";

import { COMMENT_MAX } from "../domain/limits";
import { WRITING_AS_SELF } from "../domain/page";

import type { ChatOutbox } from "./use-chat-outbox";

/**
 * Chat's composer (Kickoff 4 decision 28), loaded after the page (`task-chat.tsx`). The draft and
 * the messages on their way are the caller's (they outlive a back and the sheet, `useChatOutbox`):
 * a message leaves the box with the tap, so the box is free for the next one while it is sent. A
 * freelancer's coordinator picks who is writing: themselves or the freelancer ("Ravi for Asha",
 * ADR-0013); the guard checks it again.
 *
 * **The look (v1.8 V5b E, the approved chat sample):** a rounded field that grows with the text up
 * to five lines, and a round Send beside it. **Send's colour (colour rule, Kickoff 4 decision
 * 26):** the solid neutral commit in the phone's Chat sheet (its own layer) and on a laptop when
 * the screen holds no other solid action; inline beside the next step's solid button it is the
 * neutral outline (still a commit: offline-aware, pending).
 *
 * **Keys (owner's note 2026-10-08, ARCHITECTURE §14.3 rule 1):** on a laptop Enter sends and
 * Shift+Enter makes a new line, with a quiet hint under the field; on a phone (touch) Enter makes
 * a new line and Send sends, so nothing goes by accident (`keyIntent`). Never while an IME is
 * composing, never a blank message, never while a send is pending; focus stays in the field.
 */
export function ChatComposer({
  body,
  onBodyChange,
  writingFor,
  onWritingForChange,
  forOptions,
  solid,
  outbox,
}: {
  body: string;
  onBodyChange: (body: string) => void;
  writingFor: string;
  onWritingForChange: (writingFor: string) => void;
  forOptions: { id: string; name: string }[];
  /** Send is the layer's one solid commit (the phone's sheet, or a laptop screen without one). */
  solid: boolean;
  outbox: ChatOutbox;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const hint = useHint(field);
  const laptop = useFinePointer();
  const [empty, setEmpty] = useState(false);
  const { action, refused } = outbox;
  const { pending } = action;
  const error = empty ? "Write something first." : refused;

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!body.trim()) {
      setEmpty(true);
      return;
    }
    outbox.send(body, writingFor === WRITING_AS_SELF ? null : writingFor);
    onBodyChange("");
    // Ready for the next message on a laptop (a clicked Send took the focus); on a phone the
    // keyboard is never opened again by itself.
    if (finePointer()) field.current?.focus();
  }

  return (
    <form
      data-keeps-fresh=""
      onSubmit={submit}
      noValidate
      data-slot="task-chat-composer"
      className="flex min-w-0 flex-col gap-2"
    >
      {forOptions.length > 0 ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <label htmlFor={`${id}-as`} className="text-muted-foreground text-xs">
            Writing as
          </label>
          <Select value={writingFor} onValueChange={onWritingForChange}>
            <SelectTrigger id={`${id}-as`} className="min-w-0 flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={WRITING_AS_SELF}>Yourself</SelectItem>
              {forOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  For {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="flex min-w-0 items-end gap-2">
        <Textarea
          ref={field}
          aria-label="Message"
          name="comment"
          rows={1}
          maxLength={COMMENT_MAX}
          placeholder={hint}
          value={body}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-keyshortcuts={laptop ? "Enter" : undefined}
          // Grows with the text up to five lines (16px type and 24px lines on a phone, 14px and
          // 20px from `md`), then scrolls inside itself.
          className="rounded-composer bg-background dark:bg-background soft:bg-field field-sizing-content max-h-36 min-h-11 min-w-0 flex-1 resize-none px-4 py-2.5 md:max-h-31"
          keyHint={false}
          onChange={(event) => {
            onBodyChange(event.target.value);
            setEmpty(false);
            if (refused) outbox.forgetRefusal();
          }}
          onKeyDown={(event) => {
            const intent = keyIntent(event, {
              field: "composer",
              finePointer: finePointer(),
              value: body,
              pending,
            });
            if (intent === "send" || intent === "ignore") event.preventDefault();
            if (intent === "send") event.currentTarget.form?.requestSubmit();
          }}
        />
        <Button
          type="submit"
          variant={solid ? "primary" : "secondary"}
          size="icon"
          commits
          aria-label="Send"
          data-slot="chat-send"
          className="size-11 shrink-0 rounded-full"
          pending={pending}
          // Icon-only: a spinner stands in while it sends (`aria-busy`).
          pendingLabel="Sending…"
        >
          <SendHorizontalIcon aria-hidden className="size-5" />
        </Button>
      </div>
      {laptop && body.trim() !== "" ? (
        <p data-slot="composer-hint" className="text-muted-foreground px-4 text-xs">
          Enter to send · Shift+Enter for a new line
        </p>
      ) : null}
      {error ? <ErrorText id={`${id}-error`}>{error}</ErrorText> : null}
      <ActionStatus action={action} />
    </form>
  );
}

/** Whom a message reaches: the people on the task, its Admin and the Owner all read it (22 Dec 2026). */
const EVERYONE = "Message everyone on this task…";
const SHORT = "Message the task…";

/** The empty box's words, on one line: the short ones where the whole doesn't fit (large text on a phone). */
function useHint(field: RefObject<HTMLTextAreaElement | null>): string {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const box = field.current;
    const pen = document.createElement("canvas").getContext("2d");
    if (!box || !pen) return;
    const read = () => {
      const style = getComputedStyle(box);
      pen.font = `${style.fontSize} ${style.fontFamily}`;
      const sides = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
      setFits(pen.measureText(EVERYONE).width <= box.clientWidth - sides);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(box);
    return () => observer.disconnect();
  }, [field]);
  return fits ? EVERYONE : SHORT;
}
