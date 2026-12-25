"use client";

import { useSearchParams } from "next/navigation";

import { cn } from "@/core/lib/utils";
import { DetailHeader } from "@/core/ui/composites/page-header";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { TASK_BACK } from "../domain/back";
import { parseTaskView, type TaskView } from "../domain/views";

import { TappedPhoneTitle, TappedTitle } from "./tapped-title";
import { ChatComposerSkeleton, ChatFeedSkeleton, ChatHeadSkeleton } from "./task-chat-skeleton";

/**
 * The task page's loading screen below its first glance (Kickoff 4 decision 31): the views' bar
 * and **the view the address asks for** (`?tab=`), traced, so a task opened on Details or Chat
 * loads in the shape it lands in: Work (the landing view) by default (an old `?tab=activity` too:
 * its History is a sheet over Work), Chat's panel on a laptop in one column and Chat's full-height
 * view over Work on a phone (v1.8 V5b E). Beside the right side there is no bar and Work always
 * shows (`TaskSideSkeleton` has the rest).
 * The same CSS as the page decides what shows where (`TaskViewPanel`), so nothing waits for
 * JavaScript. Every column is `min-w-0`, so a rem-wide bar never widens a phone at 200% text.
 */
export function TaskViewsSkeleton({ view: asked }: { view?: TaskView | undefined } = {}) {
  const fromAddress = parseTaskView(useSearchParams().get("tab"));
  const view = asked ?? fromAddress;
  return (
    <>
      <div
        aria-hidden
        data-slot="loading-task-tabs"
        // A laptop's bar (task chat height): its own 8px band and the tabs (⤢ is the chat head's).
        className="bg-background soft:bg-transparent sticky top-[var(--app-page-header-h,2.75rem)] z-10 -mx-4 border-b px-4 py-2 md:top-(--app-top-bar-h) md:mx-0 md:flex md:min-w-0 md:items-center md:gap-2 md:border-transparent md:px-0 md:py-2 @min-[50rem]:hidden"
      >
        <div className="bg-muted flex gap-1 rounded-lg p-1 md:inline-flex md:shrink-0">
          {["w-10", "w-9", "w-12"].map((width, index) => (
            <div
              key={width}
              className={cn(
                "flex min-h-11 min-w-0 flex-1 items-center justify-center px-3 md:flex-none md:px-4",
                index === 2 && "md:hidden",
              )}
            >
              <Skeleton className={`h-3.5 ${width}`} />
            </div>
          ))}
        </div>
      </div>

      {/* Work: its first block (the files, or the brief: a heading and a line either way). */}
      <div
        aria-hidden
        data-slot="loading-task-work"
        data-view={view}
        className="hidden min-w-0 flex-col gap-2 data-[view=work]:flex max-md:data-[view=chat]:flex md:data-[view=details]:flex @max-[50rem]:order-2 @min-[50rem]:flex"
      >
        {/* Only what every task page shares: the head of its first block, at the sizes of the Uploads
            place. The type, the files and the stages are not known before the task is, so nothing is
            drawn under it to move: the page grows down from here, and a task that takes no files (a
            meeting) shows its Brief in this slot (owner's walk 18 Dec, B4). Neutral (his re-walk,
            19 Dec): a heading and a line, and its border transparent, so such a task never sees an
            Uploads box. **Room only, nothing drawn** (owner, 24 Dec 2026): a heading and a line promised
            a brief on tasks that say "No brief or stages on this task." */}
        <div
          data-slot="loading-task-files"
          className="mb-4 flex min-w-0 flex-col rounded-lg border border-transparent px-4"
        >
          <div className="min-h-14 md:min-h-12" />
          <div className="min-h-11 md:min-h-10" />
        </div>
      </div>

      {/* Chat on a laptop in one column (v1.8 V5b E): the panel, its head, the feed, the pinned
          composer. */}
      <div
        aria-hidden
        data-slot="loading-task-chat"
        data-view={view}
        className="bg-card border-border shadow-raised rounded-sheet hidden h-[max(20rem,calc(100dvh-22rem))] min-w-0 flex-col overflow-hidden border md:data-[view=chat]:flex @max-[50rem]:order-2 @min-[50rem]:hidden"
      >
        <ChatHeadSkeleton />
        <ChatFeedSkeleton />
        <div className="bg-card border-t px-3 pt-2.5 pb-2">
          <ChatComposerSkeleton />
        </div>
      </div>

      {/* Chat on a phone: the full-height view over Work, its back and title, feed, composer. */}
      <div
        aria-hidden
        data-slot="loading-task-chat-sheet"
        data-view={view}
        className="bg-background fixed inset-0 z-50 hidden flex-col border-t pt-[var(--app-safe-top)] shadow-lg max-md:data-[view=chat]:flex"
      >
        <div className="flex items-center gap-1 border-b pr-4 pl-1">
          <div className="flex size-11 shrink-0 items-center justify-center">
            <Skeleton className="size-5" />
          </div>
          <div className="flex min-h-11 min-w-0 flex-1 items-center">
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <ChatFeedSkeleton />
        <div className="border-t px-3 pt-2.5 pb-[calc(0.625rem+var(--app-safe-bottom))]">
          <ChatComposerSkeleton />
        </div>
      </div>
    </>
  );
}

/**
 * The right side while the task loads (the final task page, owner 22 Dec 2026), and Details where
 * there is one column (a phone's view; under the work on a laptop). **Neutral:** the Details | Chat
 * switch and the box to write in, as small as a chat nobody has written in: whether anyone has is not
 * known before the task is, and a tall card that folds up is the worse promise (owner, 24 Dec 2026).
 * With messages it grows down from here. Asked for the chat itself (`?tab=chat`, an alert about a
 * message), there is one, and the card stands to the foot of the screen. Asked for Details (`?tab=details`), it
 * is the people, each once, then the facts as label and value pairs (PP-task-3).
 */
export function TaskSideSkeleton({ view: asked }: { view?: TaskView | undefined } = {}) {
  const fromAddress = parseTaskView(useSearchParams().get("tab"));
  const view = asked ?? fromAddress;
  return (
    // The page's own container query and sizes (`task-side`).
    <div
      aria-hidden
      data-slot="loading-task-side"
      className="soft:@min-[50rem]:mt-[calc(var(--app-top-bar-h)+0.25rem)] contents @min-[50rem]:sticky @min-[50rem]:top-[calc(var(--app-top-bar-h)+1.5rem)] @min-[50rem]:flex @min-[50rem]:h-[calc(100dvh-var(--app-top-bar-h)-3rem-var(--app-bands-h,0px))] @min-[50rem]:min-h-80 @min-[50rem]:w-[38%] @min-[50rem]:max-w-[26.25rem] @min-[50rem]:min-w-80 @min-[50rem]:shrink-0 @min-[50rem]:flex-col @min-[50rem]:gap-3 @min-[50rem]:self-start"
    >
      {/* The viewer's step, or Remind: the right half of the row either way. */}
      <div
        data-slot="loading-task-now"
        className="border-border bg-action-box hidden min-w-0 justify-end rounded-lg border p-3 md:flex @max-[50rem]:order-1 @min-[50rem]:shrink-0 @min-[50rem]:border-0 @min-[50rem]:bg-transparent @min-[50rem]:p-0"
      >
        <Skeleton className="h-9 w-[calc(50%-0.25rem)] rounded-lg" />
      </div>
      <div
        data-slot="loading-task-conversation"
        data-view={view}
        className="@min-[50rem]:bg-card @min-[50rem]:border-border @min-[50rem]:shadow-raised @min-[50rem]:rounded-sheet contents @min-[50rem]:flex @min-[50rem]:min-h-0 @min-[50rem]:flex-initial @min-[50rem]:flex-col @min-[50rem]:overflow-hidden @min-[50rem]:border @min-[50rem]:data-[view=chat]:flex-1"
      >
        <div className="border-border hidden shrink-0 items-center gap-1 border-b p-1.5 @min-[50rem]:flex">
          <div className="bg-muted flex min-w-0 flex-1 gap-1 rounded-lg p-1">
            {["w-12", "w-9"].map((width) => (
              <div key={width} className="flex h-9 min-w-0 flex-1 items-center justify-center">
                <Skeleton className={`h-3.5 ${width}`} />
              </div>
            ))}
          </div>
          {/* The enlarge icon comes with the first message (`TaskSide`), and only a chat asked for has one for sure. */}
          {view === "chat" ? (
            <div className="flex size-11 shrink-0 items-center justify-center">
              <Skeleton className="size-4 rounded-sm" />
            </div>
          ) : null}
        </div>
        <div
          data-slot="loading-task-details"
          data-view={view}
          className="min-w-0 flex-col max-md:hidden max-md:data-[view=details]:flex md:flex @max-[50rem]:order-3 @min-[50rem]:hidden @min-[50rem]:min-h-0 @min-[50rem]:overflow-hidden @min-[50rem]:data-[view=details]:flex"
        >
          <div className="border-border bg-card shadow-raised flex min-w-0 flex-col gap-4 rounded-lg border p-4 @min-[50rem]:rounded-none @min-[50rem]:border-0 @min-[50rem]:bg-transparent @min-[50rem]:shadow-none">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex h-5 items-center">
                <Skeleton className="h-4 w-14" />
              </div>
              <div className="divide-border -mx-1 divide-y">
                {["w-36", "w-28"].map((width, index) => (
                  <div
                    key={width}
                    data-slot={index === 0 ? "loading-task-person" : undefined}
                    className="flex min-w-0 flex-col gap-0.5 px-1 py-2"
                  >
                    <div className="flex h-5 min-w-0 items-center gap-2">
                      <Skeleton className="size-5 shrink-0 rounded-full" />
                      <Skeleton className={`h-4 ${width} max-w-full`} />
                    </div>
                    <div className="flex h-4 min-w-0 items-center pl-7">
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex h-5 items-center">
                <Skeleton className="h-4 w-28" />
              </div>
              <div className="grid min-w-0 grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2">
                {["w-24", "w-40", "w-32"].map((width) => (
                  <div key={width} className="contents">
                    <div className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-16" />
                    </div>
                    <div className="flex h-5 min-w-0 items-center">
                      <Skeleton className={`h-4 ${width} max-w-full`} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div
          data-slot="loading-task-write"
          data-view={view}
          className={cn(
            "bg-card mt-auto hidden shrink-0 px-3 pt-2.5 pb-2.5 @min-[50rem]:block @min-[50rem]:data-[view=details]:hidden",
            view === "chat" && "border-t",
          )}
        >
          <ChatComposerSkeleton />
        </div>
      </div>
    </div>
  );
}

/**
 * A task's page traced (4.4; the final task page, owner 22 Dec 2026; decision 31): the title bar
 * (with the ⋯ an Owner or Admin usually has), the first line (the state chip and the deadline), for
 * Staff the next step's sticky bar at a phone's foot (a Staff member nearly always has one), the
 * views' bar and **the view the address asks for** (`TaskViewsSkeleton`), and the right side
 * (`TaskSideSkeleton`). The same two columns as the page, from the same width; on a phone the parts
 * sit straight in the page. What only some tasks have (a shoot's day and place, the client, where a
 * task stands) is not drawn: the page grows down from here.
 * Every column is `min-w-0`, so a rem-wide bar never widens a phone at 200% text (3c review).
 *
 * Drawn by the route's `loading.tsx` and, on a tap the router could not answer from its
 * prefetches, by `TaskTapSkeleton` (#143): one component, so the two never differ. `view` is the
 * view the tapped address asks for; the route's own loading screen reads it from its address.
 */
export function TaskPageSkeleton({ manages, view }: { manages: boolean; view?: TaskView }) {
  return (
    <div className="@container min-w-0">
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading the task"
        data-slot="loading-task"
        className="flex min-w-0 flex-col gap-4 @min-[50rem]:flex-row @min-[50rem]:items-start @min-[50rem]:gap-8"
      >
        <div className="contents @min-[50rem]:flex @min-[50rem]:min-w-0 @min-[50rem]:flex-1 @min-[50rem]:flex-col @min-[50rem]:gap-4">
          <DetailHeader
            back={TASK_BACK}
            // No chip or action on the title row (the chip is on the line under it, the action tops
            // the right side; a phone's sticky bar).
            titleLines="whole"
            title={
              // The title's own line box: 24px on a phone, 32px from `md` up (`PageHeader`'s h1).
              <TappedTitle>
                <span className="flex h-6 items-center md:h-(--title-line)">
                  <Skeleton className="h-5 w-48 max-w-full" />
                </span>
              </TappedTitle>
            }
            // History (every viewer), then the ⋯ an Owner or Admin usually has.
            menu={
              <>
                <Skeleton aria-hidden className="size-11 rounded-lg" />
                {manages ? (
                  <Skeleton aria-hidden className="size-11 rounded-lg md:size-(--button-h)" />
                ) : null}
              </>
            }
            className="mb-0 flex-wrap md:mb-0"
          />
          {/* The first line: the state chip and the deadline, one line on a laptop, two on a phone. No
              priority bar: only High and Urgent show one (the Owner, 19 Dec 2026), and most tasks
              are neither. */}
          <div aria-hidden data-slot="loading-task-glance" className="flex min-w-0 flex-col gap-2">
            {/* A phone's full title under the one-line bar (its 28px line). */}
            <TappedPhoneTitle>
              <div
                data-slot="loading-task-title-bar"
                className="flex h-7 min-w-0 items-center md:hidden"
              >
                <Skeleton className="h-5 w-56 max-w-full" />
              </div>
            </TappedPhoneTitle>
            <div className="max-md:contents md:flex md:h-5 md:min-w-0 md:items-center md:gap-x-3.5">
              <Skeleton className="h-5 w-20 rounded-full" />
              <div className="flex h-5 min-w-0 items-center gap-1.5">
                <Skeleton className="size-4 shrink-0 rounded-sm" />
                <Skeleton className="h-4 w-36 max-w-full" />
              </div>
            </div>
          </div>
          {manages ? null : (
            <div
              aria-hidden
              data-slot="loading-task-step"
              className="border-border bg-card/95 fixed inset-x-0 bottom-[calc(var(--app-bottom-nav-h)+var(--app-safe-bottom)+var(--app-bands-h,0px))] z-30 flex border-t py-3 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] md:hidden"
            >
              <Skeleton className="h-11 flex-1 rounded-lg" />
            </div>
          )}
          <TaskViewsSkeleton view={view} />
        </div>
        <TaskSideSkeleton view={view} />
        <span className="sr-only">Loading the task</span>
      </div>
    </div>
  );
}
