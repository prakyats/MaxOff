"use client";

import { Maximize2Icon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/core/lib/utils";
import { markLive } from "@/core/ui/navigation/attributes";
import { Button } from "@/core/ui/primitives/button";

import { chatLabel } from "../domain/page";

import { useTaskView } from "./task-view";

/**
 * The head of a laptop's right side (the final task page, owner 22 Dec 2026, version B: "Option B,
 * but … reduce the width"): **Details | Chat** take turns, Chat first, and ⤢ enlarges the chat. The
 * choice is the page's own view (`?tab=details`, the one a phone has), so a refresh or a shared link
 * keeps it and it never adds a history step (ARCHITECTURE §14.2 d). ⤢ stands there only while the chat
 * does (issue #89; Details keeps its place empty, so the switch never moves under a tap), and comes with
 * the first message: before it there is nothing to enlarge.
 */
export function TaskSideHead({
  empty,
  quiet = false,
}: {
  /** Nobody has written yet. */
  empty: boolean;
  /** A finished task nags about nothing (as `TaskTabs`). */
  quiet?: boolean;
}) {
  const { view, choose, unread, setEnlarged, enlargeRef } = useTaskView();
  const details = view === "details";
  const option = (name: "details" | "chat", label: string) => {
    const current = (name === "details") === details;
    return (
      <button
        type="button"
        // A tap before the page is alive is held for it, as on the phone's bar (`TaskTabs`).
        ref={markLive}
        data-hold-tap={`task-view:${name}`}
        data-slot="task-side-option"
        data-side-view={name}
        aria-current={current ? "true" : undefined}
        aria-controls={`task-panel-${name}`}
        onClick={() => choose(name === "details" ? "details" : "work")}
        className={cn(
          "pressable text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-segment flex min-h-9 min-w-0 flex-1 items-center justify-center px-2 text-sm font-medium outline-none select-none focus-visible:ring-2",
          current && "bg-segment text-foreground shadow-sm",
        )}
      >
        {label}
      </button>
    );
  };
  return (
    <div
      data-slot="task-side-head"
      className="border-border hidden shrink-0 items-center gap-1 border-b p-1.5 @min-[50rem]:flex"
    >
      <div
        role="group"
        aria-label="Beside the work"
        data-slot="task-side-switch"
        className="bg-muted flex min-w-0 flex-1 gap-1 rounded-lg p-1"
      >
        {option("details", "Details")}
        {option("chat", chatLabel(details && !quiet ? unread : 0))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        ref={enlargeRef}
        data-slot="task-chat-enlarge"
        aria-label="Enlarge the chat"
        title="Enlarge the chat"
        aria-haspopup="dialog"
        className={cn(
          "text-muted-foreground size-11 shrink-0",
          details && "invisible",
          empty && "hidden",
        )}
        onClick={() => setEnlarged(true)}
      >
        <Maximize2Icon aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Details: on a laptop the right side's other view, as tall as what it says (the card shrinks to it
 * and scrolls inside itself on a low window); in one column and on a phone the card it has always
 * been, under the work and as a view of its own.
 */
export function TaskSideDetails({ children }: { children: ReactNode }) {
  const { view } = useTaskView();
  return (
    <aside
      id="task-panel-details"
      aria-label="Details"
      data-slot="task-panel-details"
      data-view={view}
      className="min-w-0 flex-col gap-6 max-md:hidden max-md:data-[view=details]:flex md:flex @max-[50rem]:order-3 @min-[50rem]:hidden @min-[50rem]:min-h-0 @min-[50rem]:overflow-y-auto @min-[50rem]:overscroll-contain @min-[50rem]:data-[view=details]:flex"
    >
      {children}
    </aside>
  );
}
