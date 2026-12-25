"use client";

import { ArrowDownIcon } from "lucide-react";
import {
  Fragment,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "@/core/lib/utils";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { Button } from "@/core/ui/primitives/button";

import {
  type ChatEvent,
  type ChatGroup,
  type ChatMessage,
  chatRows,
  type Outgoing,
} from "../domain/chat";

import { LinkedText } from "./linked-text";

/** Within this many pixels of the foot, the reader is "at the latest" and new messages follow. */
const NEAR_FOOT_PX = 48;

/** Where the reader was: the first message in view and how far down it sat, or at the latest. */
export type ChatPlace = { id: string; offset: number } | "foot";

function placeIn(node: HTMLElement): ChatPlace {
  if (node.scrollHeight - node.scrollTop - node.clientHeight <= NEAR_FOOT_PX) return "foot";
  const top = node.getBoundingClientRect().top;
  for (const message of node.querySelectorAll<HTMLElement>("[data-message]")) {
    const box = message.getBoundingClientRect();
    if (box.bottom > top) return { id: message.dataset.message ?? "", offset: box.top - top };
  }
  return "foot";
}

/**
 * Chat's feed (v1.8 V5b E, the approved sample): its own scroller, the day dividers, the red
 * "New" line, the task's quiet event lines and the grouped bubbles, "Load earlier" at the top.
 *
 * **Where it opens:** at the "New" line when something is unread, otherwise at the latest. Coming
 * back to it keeps the reader's place (the final task page, 22 Dec 2026): from Details or another tab,
 * and through the large chat and out of it (`placeRef`), unless something new came in the meantime. **A message
 * arriving** (the page's refresh path re-reads it) follows to the foot when the reader is there or
 * wrote it; scrolled up, it shows "Jump to latest" instead.
 * **Load earlier** keeps the message the reader was on where it was.
 */
export function ChatFeed({
  messages,
  events,
  more,
  newFrom,
  visible,
  loadingEarlier,
  earlierError,
  onLoadEarlier,
  outgoing,
  stuck,
  placeRef,
  className,
}: {
  /** Every message held, oldest first. */
  messages: readonly ChatMessage[];
  events: readonly ChatEvent[];
  /** Earlier messages remain to load. */
  more: boolean;
  /** The first unread message's id: the "New" line goes before it. */
  newFrom: string | null;
  /** Chat is in front of the reader now. */
  visible: boolean;
  loadingEarlier: boolean;
  earlierError: boolean;
  onLoadEarlier: () => void;
  /**
   * One's own messages on their way (v5.0, owner's walk 18 Dec 2026: a 2–3 s send showed nothing):
   * drawn at the foot at once, faded and "Sending…", until they are saved and each one's saved
   * message takes its place.
   */
  outgoing: readonly Outgoing[];
  /** Their answer was lost (v7.0): nothing is being sent until Retry, so it is not said to be. */
  stuck: boolean;
  /** The feed leaves its place here when it moves between the page and the large chat. */
  placeRef: RefObject<ChatPlace | null>;
  className?: string;
}) {
  const rows = useMemo(
    () => chatRows(messages, events, { newFrom, complete: !more }),
    [messages, events, newFrom, more],
  );
  const scroller = useRef<HTMLDivElement | null>(null);
  const atFoot = useRef(true);
  const [jump, setJump] = useState(false);

  const toFoot = useCallback(() => {
    const node = scroller.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
    atFoot.current = true;
    setJump(false);
  }, []);

  // Opening: at the "New" line, else where the reader left it, else the latest.
  const opened = useRef(false);
  const scrolled = useRef(0);
  // When Chat went out of their sight (Details took its turn, another tab came in front): how far down
  // they were, null at the foot, and the "New" line they had. Only another one is news on return.
  const left = useRef<{ top: number | null; line: string | null } | null>(null);
  useLayoutEffect(() => {
    if (!visible) {
      if (opened.current) {
        left.current = { top: atFoot.current ? null : scrolled.current, line: newFrom };
      }
      opened.current = false;
      return;
    }
    if (opened.current) return;
    const node = scroller.current;
    if (!node || node.clientHeight === 0) return;
    opened.current = true;
    const moved = placeRef.current;
    placeRef.current = null;
    const message =
      moved && moved !== "foot"
        ? node.querySelector<HTMLElement>(`[data-message="${CSS.escape(moved.id)}"]`)
        : null;
    const line = node.querySelector<HTMLElement>('[data-slot="chat-new-line"]');
    const at = (top: number) => {
      node.scrollTop = top;
      atFoot.current = node.scrollHeight - node.scrollTop - node.clientHeight <= NEAR_FOOT_PX;
    };
    if (message && moved && moved !== "foot") {
      const now = message.getBoundingClientRect().top - node.getBoundingClientRect().top;
      at(node.scrollTop + now - moved.offset);
    } else if (moved === "foot") {
      toFoot();
    } else if (line && newFrom !== left.current?.line) {
      at(Math.max(0, line.offsetTop - 8));
    } else if (left.current && left.current.top !== null) {
      at(left.current.top);
    } else {
      toFoot();
    }
  }, [visible, rows, newFrom, toFoot, placeRef]);

  // Drawn somewhere else next (the large chat, or back in the page), still in front of the reader:
  // the place goes along. A phone's chat that was closed first opens as new, at "New" or the latest.
  useLayoutEffect(() => {
    const node = scroller.current;
    const open = opened;
    return () => {
      if (node && open.current && node.clientHeight > 0) placeRef.current = placeIn(node);
    };
  }, [placeRef]);

  // The panel gets shorter or taller (the field grows, a phone's keyboard): the latest stays in view.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      if (opened.current && atFoot.current) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // A new latest message: follow it at the foot (or one's own), otherwise offer the jump.
  const latest = messages[messages.length - 1];
  const latestId = useRef(latest?.id ?? null);
  useLayoutEffect(() => {
    const id = latest?.id ?? null;
    if (id === latestId.current) return;
    latestId.current = id;
    if (!opened.current) return;
    if (latest?.own || atFoot.current) toFoot();
    else setJump(true);
  }, [latest, toFoot]);

  // One's own message on its way: follow it to the foot.
  useLayoutEffect(() => {
    if (outgoing.length > 0) toFoot();
  }, [outgoing.length, toFoot]);

  // Load earlier: the page grows above; the message on screen stays where it was.
  const oldestId = messages[0]?.id ?? null;
  const before = useRef<{ id: string | null; height: number; top: number }>({
    id: oldestId,
    height: 0,
    top: 0,
  });
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (before.current.id !== oldestId && before.current.height > 0) {
      node.scrollTop = before.current.top + (node.scrollHeight - before.current.height);
    }
    before.current = { id: oldestId, height: 0, top: 0 };
  }, [oldestId]);
  const loadEarlier = () => {
    const node = scroller.current;
    if (node) before.current = { id: oldestId, height: node.scrollHeight, top: node.scrollTop };
    onLoadEarlier();
  };

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={scroller}
        data-slot="task-chat-thread"
        onScroll={(event) => {
          const node = event.currentTarget;
          scrolled.current = node.scrollTop;
          atFoot.current = node.scrollHeight - node.scrollTop - node.clientHeight <= NEAR_FOOT_PX;
          if (atFoot.current && jump) setJump(false);
        }}
        className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-4 py-3"
      >
        {more ? (
          <div className="flex flex-col items-center gap-1 pb-2">
            <Button
              type="button"
              variant="ghost"
              data-slot="chat-load-earlier"
              className="text-muted-foreground min-h-11 rounded-full px-4"
              pending={loadingEarlier}
              pendingLabel="Loading…"
              onClick={loadEarlier}
            >
              Load earlier
            </Button>
            {earlierError ? (
              <p role="alert" className="text-muted-foreground text-xs">
                Couldn&apos;t load earlier messages. Try again.
              </p>
            ) : null}
          </div>
        ) : null}
        {rows.map((row) => (
          <Fragment key={row.key}>{rowView(row)}</Fragment>
        ))}
        {outgoing.length > 0 ? (
          <div
            data-slot="chat-group"
            data-own="true"
            className="mt-2 flex max-w-[75%] min-w-0 flex-col items-end gap-0.5 self-end @min-[50rem]:max-w-[88%]"
          >
            {outgoing.map((message) => (
              <div
                key={message.key}
                data-slot="task-comment-sending"
                className={cn(
                  "rounded-bubble bg-primary text-primary-foreground rounded-r-control first-of-type:rounded-tr-bubble w-max max-w-full min-w-0 px-3 py-2 text-sm",
                  message.savedId === null && "opacity-70",
                )}
              >
                <LinkedText text={message.body} />
              </div>
            ))}
            {outgoing.some((message) => message.savedId === null) ? (
              <span role="status" className="text-muted-foreground mx-2.5 mt-0.5 text-xs">
                {stuck ? "Not sent yet" : "Sending…"}
              </span>
            ) : null}
          </div>
        ) : null}
        {messages.length === 0 && outgoing.length === 0 ? (
          <p
            className="text-muted-foreground my-auto px-6 py-8 text-center text-sm"
            data-slot="task-comments-empty"
          >
            No messages yet. Ask a question or post an update: everyone on the task sees it.
          </p>
        ) : null}
      </div>
      {jump ? (
        <Button
          type="button"
          variant="secondary"
          data-slot="chat-jump"
          onClick={toFoot}
          className="bg-surface-3 shadow-floating absolute right-4 bottom-3 min-h-11 rounded-full px-4"
        >
          <ArrowDownIcon aria-hidden />
          Jump to latest
        </Button>
      ) : null}
    </div>
  );
}

function rowView(row: ReturnType<typeof chatRows>[number]) {
  switch (row.kind) {
    case "day":
      return (
        <p
          data-slot="chat-day"
          className="text-muted-foreground before:bg-border after:bg-border mt-2.5 mb-2 flex items-center gap-2.5 text-xs font-semibold before:h-px before:flex-1 after:h-px after:flex-1"
        >
          {row.label}
        </p>
      );
    case "new":
      return (
        <p
          data-slot="chat-new-line"
          className="text-danger after:bg-brand my-2 flex items-center gap-2.5 text-xs font-semibold after:h-px after:flex-1"
        >
          New
        </p>
      );
    case "event":
      return (
        <p
          data-slot="chat-event"
          className="text-muted-foreground bg-surface-2 border-border my-2 self-center rounded-full border px-2.5 py-0.5 text-center text-xs break-words"
        >
          {row.event.text}
        </p>
      );
    case "group":
      return <GroupView group={row} />;
  }
}

function GroupView({ group }: { group: ChatGroup }) {
  const { own } = group;
  return (
    <div
      data-slot="chat-group"
      data-own={own ? "true" : "false"}
      className={cn(
        // Beside the work the panel is narrower, so a bubble may take more of it.
        "mt-2 flex max-w-[75%] min-w-0 items-end gap-2 @min-[50rem]:max-w-[88%]",
        own ? "flex-row-reverse self-end" : "self-start",
      )}
    >
      {own ? null : <PersonAvatar person={group.face} size={28} />}
      <div className={cn("flex min-w-0 flex-col gap-0.5", own && "items-end")}>
        {/* Others by name; one's own only when written for a freelancer ("You for Asha"). */}
        {own && group.author === "You" ? null : (
          <p
            aria-hidden
            className={cn("text-muted-foreground mb-0.5 text-xs", own ? "mr-2.5" : "ml-2.5")}
          >
            {group.author}
          </p>
        )}
        {group.messages.map((message) => (
          <div
            key={message.id}
            data-message={message.id}
            data-slot="task-comment"
            data-own={own ? "true" : "false"}
            className={cn(
              "rounded-bubble w-max max-w-full min-w-0 px-3 py-2 text-sm",
              own
                ? "bg-primary text-primary-foreground [&_a]:text-primary-foreground rounded-r-control first-of-type:rounded-tr-bubble"
                : // The sample's raised surface; on the laptop panel's white card (light) it would vanish,
                  // so a muted fill there (DESIGN §Decisions, sample fidelity flags).
                  "bg-surface-3 md:bg-muted md:dark:bg-surface-3 text-foreground rounded-l-control first-of-type:rounded-tl-bubble",
            )}
          >
            <span className="sr-only">
              {message.author}, {message.time}:{" "}
            </span>
            <LinkedText text={message.body} />
          </div>
        ))}
        <time
          aria-hidden
          dateTime={group.at}
          className="text-muted-foreground mx-2.5 mt-0.5 text-xs"
        >
          {group.time}
        </time>
      </div>
    </div>
  );
}
