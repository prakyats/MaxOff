"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "@/core/lib/utils";
import { markLive } from "@/core/ui/navigation/attributes";
import { replaceViewAddress } from "@/core/ui/navigation/view-address";
import { closeOverlaysThen } from "@/core/ui/overlay/overlay-history";
import { useIsDesktop } from "@/core/ui/viewport/use-desktop";
import { useInFront } from "@/core/ui/viewport/use-in-front";

import { barStuck } from "../domain/chat-space";
import { chatLabel, parseTaskView, shownView, type TaskView, viewQuery } from "../domain/page";
import type { AnsweredStep } from "../domain/task";

/** The dialogs of the task's work, opened from the next-step bar or from ⋯. */
export type StepDialog = "done" | "approve" | "reject" | "takeOver" | "resume";

type TaskViewState = {
  /** The view chosen (the URL's `?tab=`); what a screen shows of it is `shownView`. */
  view: TaskView;
  choose: (view: TaskView) => void;
  /** Null until hydration: CSS draws the layout, this decides what a tap does. */
  desktop: boolean | null;
  /** The phone's Chat sheet (decision 28): a layer over the page, never a view. */
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  /**
   * The laptop's enlarged chat (⤢, task chat height, owner 23 Oct): a large panel over the dimmed
   * page, an overlay layer (back, Esc and ✕ close it, §14.2 a), never a view.
   */
  enlarged: boolean;
  setEnlarged: (open: boolean) => void;
  /** A laptop's Work | Chat bar is stuck under the top bar (the header has scrolled away). */
  stuck: boolean;
  /** The views' bar's band, so the stuck state is the page's. */
  bandRef: RefObject<HTMLDivElement | null>;
  /**
   * The work and the right side stand beside each other (the final task page, owner 22 Dec 2026):
   * the page's content is 50rem wide or more, the container query's own line. What is drawn is
   * CSS alone, so the first paint is right; this only answers what a script has to know (is the chat
   * in front of the reader, whose button takes the focus back). Never on a phone.
   */
  wide: boolean;
  /** The page's frame, the container that line is asked of (`TaskPageFrame`). */
  frameRef: RefObject<HTMLDivElement | null>;
  /** The right side's ⤢, which takes the focus back when the large chat closes. */
  enlargeRef: RefObject<HTMLButtonElement | null>;
  /** Where the page was when the large chat opened (`setEnlarged`). */
  openedAtRef: RefObject<number>;
  /**
   * A step just answered (handed in, approved, sent back), until the refreshed page is in: the
   * status and the step's own place follow it at once (the owner's walk, 18 Dec 2026: the old
   * status and its live buttons stayed 3 to 5 seconds). Only ever set by the server's own yes, so
   * it stands however long the page takes; while the request is on its way the button's spinner
   * says so.
   */
  answered: AnsweredStep | null;
  answer: (step: AnsweredStep) => void;
  /** Chat, whichever way this screen has it: the view on a desktop, the sheet on a phone. */
  openChat: () => void;
  /** Whether the screen shows Chat now: beside the work, the view, the enlarged panel, the sheet. */
  chatShown: boolean;
  /** Shown, and the page itself in front of the viewer: what they have in sight counts as read. */
  chatVisible: boolean;
  /** The unread comments, gone as soon as Chat has been open (the server confirms on refresh). */
  unread: number;
  /** Chat marked read up to this comment (the newest shown): the unread count is gone. */
  markSeen: (upTo: string) => void;
  dialog: StepDialog | null;
  setDialog: Dispatch<SetStateAction<StepDialog | null>>;
  /**
   * A part of the page has its one solid button now (one a screen, ADR-0015): the end of the upload
   * link, once everyone has sent. The chat's Send gives way beside it (`useTakesSolid`).
   */
  solidTaken: boolean;
  takeSolid: (on: boolean) => void;
};

const TaskViewContext = createContext<TaskViewState | null>(null);

export function useTaskView(): TaskViewState {
  const state = useContext(TaskViewContext);
  if (!state) throw new Error("useTaskView() outside <TaskViewProvider>");
  return state;
}

/** For a part of the page whose solid button comes and goes while the page is open. */
export function useTakesSolid(on: boolean): void {
  const { takeSolid } = useTaskView();
  useEffect(() => {
    takeSolid(on);
    return () => takeSolid(false);
  }, [on, takeSolid]);
}

/**
 * The task page's view state (Kickoff 4 decisions 27, 28, 32). The views (Work, Chat,
 * Details) are a **view control**: choosing one replaces the URL's `?tab=` (never a push, so one
 * back leaves the task whatever was chosen; ARCHITECTURE §14.2 d), and nothing ever switches it
 * but the viewer's tap: a refresh, an action's answer or a new comment leaves it where it is.
 * A task lands on Work (the list links carry no `tab`); a refresh or a shared link keeps the view.
 * A phone has no Chat view (Chat is a full-height sheet, a layer) and one column on a laptop no
 * Details view (Details is under the work): either falls back to Work there (`shownView`). Where the
 * right side stands beside the work, Work is always in view and `?tab=details` is what the right
 * side shows (`TaskSideHead`). A phone that arrives on `?tab=chat` (a link to the conversation)
 * opens the sheet once, over Work.
 */
export function TaskViewProvider({
  unread,
  newestAt,
  stateKey,
  solidTaken: taken = false,
  children,
}: {
  /** The steps the task has taken as this page read them: an answered one stands until they move. */
  stateKey: string;
  unread: number;
  /** The newest comment's time: once Chat has been open up to it, nothing is unread. */
  newestAt: string | null;
  /** As the page read it, so the first paint has the one solid button it keeps. */
  solidTaken?: boolean;
  children: ReactNode;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const [view, setView] = useState<TaskView>(() => parseTaskView(params.get("tab")));
  const desktop = useIsDesktop();
  const inFront = useInFront();
  const [chatOpen, setChatOpen] = useState(false);
  const [enlarged, setEnlargedState] = useState(false);
  // Refs, not state: the page has them from its first paint, and is drawn once as it comes alive.
  const bandRef = useRef<HTMLDivElement>(null);
  const stuck = useStuckBar(bandRef, desktop === true);
  const frameRef = useRef<HTMLDivElement>(null);
  const wide = useWide(frameRef, desktop === true);
  const enlargeRef = useRef<HTMLButtonElement>(null);
  const openedAtRef = useRef(0);
  // An answered step belongs to the page it was answered on: the refreshed one ends it.
  const [answeredIn, setAnsweredIn] = useState<{ step: AnsweredStep; stateKey: string } | null>(
    null,
  );
  const answered = answeredIn?.stateKey === stateKey ? answeredIn.step : null;
  // The enlarged chat returns the reader to where they were on the page (task chat height).
  const scrollAt = useRef<number | null>(null);
  useEffect(() => {
    if (enlarged || scrollAt.current === null) return;
    const top = scrollAt.current;
    scrollAt.current = null;
    const frame = requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, [enlarged]);
  const [seenUpTo, setSeenUpTo] = useState<string | null>(null);
  const [dialog, setDialog] = useState<StepDialog | null>(null);
  const [solidTaken, takeSolid] = useState(taken);
  // A phone arriving on the conversation: the sheet opens once, as soon as the layout is known.
  const [arrived, setArrived] = useState(false);
  if (!arrived && desktop !== null) {
    setArrived(true);
    if (!desktop && view === "chat") setChatOpen(true);
  }

  const value = useMemo<TaskViewState>(() => {
    const choose = (next: TaskView) => {
      setView(next);
      // The page's own entry keeps the view: an overlay's spent entry is backed out first
      // (§14.1, as the list filters do), then the address is replaced (held while the router is
      // fetching: `view-address.ts`).
      closeOverlaysThen(() => {
        replaceViewAddress(`${pathname}${viewQuery(window.location.search, next)}`);
      });
    };
    const seen =
      seenUpTo !== null && newestAt !== null && Date.parse(newestAt) <= Date.parse(seenUpTo);
    const chatShown =
      desktop === true
        ? (wide && view !== "details") || view === "chat" || enlarged
        : desktop === false && chatOpen;
    return {
      view,
      choose,
      desktop,
      chatOpen,
      setChatOpen,
      enlarged,
      setEnlarged: (open: boolean) => {
        if (open) openedAtRef.current = window.scrollY;
        if (open && scrollAt.current === null) scrollAt.current = window.scrollY;
        setEnlargedState(open);
      },
      stuck,
      bandRef,
      wide,
      frameRef,
      enlargeRef,
      openedAtRef,
      openChat: () => {
        if (window.matchMedia("(min-width: 768px)").matches) choose("chat");
        else setChatOpen(true);
      },
      chatShown,
      chatVisible: chatShown && inFront,
      unread: seen ? 0 : unread,
      markSeen: setSeenUpTo,
      dialog,
      setDialog,
      solidTaken,
      takeSolid,
      answered,
      answer: (step: AnsweredStep) => setAnsweredIn({ step, stateKey }),
    };
  }, [
    view,
    desktop,
    inFront,
    chatOpen,
    enlarged,
    stuck,
    wide,
    seenUpTo,
    newestAt,
    unread,
    dialog,
    solidTaken,
    answered,
    stateKey,
    pathname,
  ]);

  return <TaskViewContext.Provider value={value}>{children}</TaskViewContext.Provider>;
}

/**
 * Which views show which panel, in CSS, so the first paint is right before any JavaScript runs:
 * Work shows for Work, for Chat on a phone (the sheet is over it), for Details on a desktop and
 * always where the right side stands beside it; Chat's panel only on a desktop, where the right side
 * is its place (there Details takes its turn: `TaskSideDetails`, the third panel).
 */
const PANEL = {
  work: "hidden data-[view=work]:flex max-md:data-[view=chat]:flex md:data-[view=details]:flex @min-[50rem]:flex",
  chat: "hidden md:data-[view=chat]:flex @min-[50rem]:flex",
} as const;

/** The page's frame: the container the two columns are asked of. */
export function TaskPageFrame({ children }: { children: ReactNode }) {
  const { frameRef } = useTaskView();
  return (
    <div ref={frameRef} className="@container min-w-0">
      {children}
    </div>
  );
}

/**
 * The two columns' own line (`@min-[50rem]`), read from the same box: 50 times the root text size. A
 * phone never asks: a measurement as the page comes alive holds up the first tap.
 */
function useWide(frame: RefObject<HTMLDivElement | null>, active: boolean): boolean {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!active || !node) return;
    const read = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setWide(node.clientWidth >= 50 * rem);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, [frame, active]);
  return active && wide;
}

/**
 * The status chip: the page's own, or the one an answered step leaves, until its page is in. Drawn
 * on the server either way (`after` holds only the steps the viewer has).
 */
export function TaskStatus({
  children,
  after,
}: {
  children: ReactNode;
  after: Partial<Record<AnsweredStep, ReactNode>>;
}) {
  const { answered } = useTaskView();
  const chip = answered ? after[answered] : undefined;
  return (
    // As tall as the chip itself: on a text line of its own it grew a pixel once the font was in.
    <span data-slot="task-status" className="flex" data-answered={chip ? answered : undefined}>
      {chip ?? children}
    </span>
  );
}

/** One view's panel. */
export function TaskViewPanel({
  name,
  children,
  className,
}: {
  name: keyof typeof PANEL;
  children: ReactNode;
  className?: string;
}) {
  const { view } = useTaskView();
  return (
    <section
      id={`task-panel-${name}`}
      aria-labelledby={`task-tab-${name}`}
      data-slot={`task-panel-${name}`}
      data-view={view}
      className={cn("min-w-0 flex-col gap-6", PANEL[name], className)}
    >
      {children}
    </section>
  );
}

/** The chosen look of a tab, per view and layout, in CSS (like the panels). */
const ACTIVE: Record<TaskView, string> = {
  work: "data-[view=work]:bg-segment data-[view=work]:text-foreground data-[view=work]:shadow-sm max-md:data-[view=chat]:bg-segment max-md:data-[view=chat]:text-foreground max-md:data-[view=chat]:shadow-sm md:data-[view=details]:bg-segment md:data-[view=details]:text-foreground md:data-[view=details]:shadow-sm",
  chat: "md:data-[view=chat]:bg-segment md:data-[view=chat]:text-foreground md:data-[view=chat]:shadow-sm",
  details:
    "data-[view=details]:bg-segment data-[view=details]:text-foreground data-[view=details]:shadow-sm",
};

/** What the stuck bar says beside the tabs (the sample's "Edit · overdue 4 days"). */
export type TaskTabsContext = {
  title: string;
  /** The deadline relative to now ("overdue 4 days", "in 2 days"); null once the task is final. */
  relative: string | null;
  overdue: boolean;
};

/**
 * The views' bar (decisions 27, 32): **Work · Chat · Details** on a phone, sticky under
 * the title bar, **Work · Chat** on a laptop in one column (Details is under the work). Beside the
 * right side there are no views to choose (`TaskSideHead` switches Details and Chat there), only the
 * thin line this bar becomes once the header has scrolled away. Each view is a 44px target; the bar
 * scrolls sideways at large text instead of squeezing its labels (§14.2 i), and nothing swipes between
 * views (a sideways swipe is the phone's back gesture). Chat carries the unread count ("Chat · 2 new");
 * on a phone it opens the sheet.
 *
 * **On a laptop (task chat height, owner 23 Oct; the sample
 * `docs/design/v18-task-chat-height-sample.html`):** the bar sticks under the top bar as the page
 * scrolls (the header scrolls away), in the same place and look, and once stuck it names the task
 * beside the tabs ("Edit · overdue 4 days"); above the work of two columns that name is the whole
 * bar, over the work as it scrolls, so it takes no room and moves nothing. The bar holds only the
 * views: ⤢ (enlarge the chat) is the chat panel's own, at its head's right end (issue #89), so Work
 * never shows it. Nothing switches by itself. A phone's bar is unchanged: no name, its own sticky
 * place under the title bar.
 */
export function TaskTabs({
  context,
  quiet = false,
}: {
  context: TaskTabsContext;
  /** A finished task nags about nothing: no "2 new" (the owner's v5.0 walk, 18 Dec 2026). */
  quiet?: boolean;
}) {
  const { view, choose, desktop, openChat, unread, stuck, bandRef } = useTaskView();
  const bar = useRef<HTMLDivElement>(null);
  const shown = shownView(view, desktop === true);
  usePublishedHeaderHeight(bar);

  // Keep the chosen view in sight when the bar scrolls (large text). The page lands on Work, the first
  // one, which is in sight already: nothing is measured until another has been chosen.
  const landed = useRef(shown === "work");
  useEffect(() => {
    if (landed.current && shown === "work") return;
    landed.current = false;
    const scroller = bar.current;
    const active = scroller?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!scroller || !active) return;
    const left = active.offsetLeft - scroller.offsetLeft;
    if (
      left < scroller.scrollLeft ||
      left + active.offsetWidth > scroller.scrollLeft + scroller.clientWidth
    ) {
      scroller.scrollLeft = Math.max(0, left - 8);
    }
  }, [shown]);

  const tabs: { name: TaskView; label: string; className?: string }[] = [
    { name: "work", label: "Work" },
    { name: "chat", label: chatLabel(quiet ? 0 : unread) },
    { name: "details", label: "Details", className: "md:hidden" },
  ];

  return (
    <div
      ref={bandRef}
      data-slot="task-tabs-band"
      data-stuck={stuck ? "true" : "false"}
      // A laptop's bar sticks under the top bar with the same left edge; once stuck, a hairline
      // under it (transparent until then, so nothing moves when it sticks). In two columns it is as
      // tall as nothing, and takes back the gap it adds.
      className="bg-background md:data-[stuck=true]:border-border soft:data-[stuck=false]:bg-transparent sticky top-[var(--app-page-header-h,2.75rem)] z-10 -mx-4 border-b px-4 py-2 md:top-(--app-top-bar-h) md:z-20 md:mx-0 md:flex md:min-w-0 md:items-center md:gap-2 md:border-transparent md:px-0 md:py-2 @min-[50rem]:-mb-4 @min-[50rem]:h-0 @min-[50rem]:border-0 @min-[50rem]:py-0"
    >
      <div
        ref={(element) => {
          bar.current = element;
          // `data-live` once hydrated: a tap from then on is the app's (specs wait for it).
          markLive(element);
        }}
        role="group"
        aria-label="Task views"
        data-slot="task-tabs"
        // A designed sideways scroller (decision 32): at large text the views scroll, not squeeze.
        data-scroll-x=""
        className="bg-muted flex gap-1 overflow-x-auto rounded-lg p-1 md:inline-flex md:max-w-full md:shrink-0 @min-[50rem]:hidden"
      >
        {tabs.map((tab) => {
          const current = tab.name === shown && !(tab.name === "chat" && desktop !== true);
          return (
            <button
              key={tab.name}
              type="button"
              ref={markLive}
              data-hold-tap={`task-view:${tab.name}`}
              id={`task-tab-${tab.name}`}
              data-slot="task-tab"
              data-view-tab={tab.name}
              data-view={view}
              aria-current={current ? "true" : undefined}
              aria-controls={
                tab.name === "chat" && desktop === false ? undefined : `task-panel-${tab.name}`
              }
              aria-haspopup={tab.name === "chat" && desktop === false ? "dialog" : undefined}
              className={cn(
                "pressable text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-11 flex-1 shrink-0 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none select-none focus-visible:ring-2 md:flex-none md:px-4",
                ACTIVE[tab.name],
                tab.className,
              )}
              onClick={() => (tab.name === "chat" ? openChat() : choose(tab.name))}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {/* Stuck only: the task's name and its deadline, so the header can scroll away. */}
      <p
        data-slot="task-tabs-context"
        aria-hidden={stuck ? undefined : true}
        className={cn(
          "text-muted-foreground hidden min-w-0 truncate text-sm",
          // Soft: the strip above it is the page's too, where the fade under the bell is already clear.
          stuck &&
            "soft:@min-[50rem]:before:absolute soft:@min-[50rem]:before:inset-x-0 soft:@min-[50rem]:before:-top-5 soft:@min-[50rem]:before:h-6 soft:@min-[50rem]:before:bg-background soft:@min-[50rem]:overflow-visible @min-[50rem]:bg-background @min-[50rem]:border-border md:ml-1.5 md:block @min-[50rem]:absolute @min-[50rem]:inset-x-0 @min-[50rem]:top-0 @min-[50rem]:ml-0 @min-[50rem]:flex @min-[50rem]:h-10 @min-[50rem]:items-center @min-[50rem]:border-b",
        )}
      >
        {/* In two columns a long name is cut before the deadline is. */}
        <span className="@min-[50rem]:text-foreground min-w-0 truncate @min-[50rem]:font-medium">
          {context.title}
        </span>
        {context.relative ? (
          <span className="shrink-0 whitespace-pre">
            {" · "}
            <span className={cn(context.overdue && "text-destructive")}>{context.relative}</span>
          </span>
        ) : null}
      </p>
    </div>
  );
}

/**
 * Whether the laptop's bar is stuck under the top bar (task chat height): read on scroll and
 * resize, once a frame at most. A phone never asks (its bar is unchanged).
 */
function useStuckBar(band: RefObject<HTMLDivElement | null>, active: boolean): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const node = band.current;
    if (!active || !node) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const stickAt = Number.parseFloat(getComputedStyle(node).top) || 0;
      setStuck(barStuck(node.getBoundingClientRect().top, stickAt, window.scrollY));
    };
    const soon = () => {
      if (frame === 0) frame = requestAnimationFrame(read);
    };
    soon();
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, [band, active]);
  return active && stuck;
}

/**
 * The title bar's height, published for the sticky views' bar to sit right under it (a long
 * title takes two lines, and large text grows it).
 *
 * **The task page's own title bar**, found from its views' bar (`inside`), never the first one in
 * the document (CI 45707707755): a task tapped while the router has drawn nothing draws its
 * skeleton's copy into `#main` outside React (`TaskTapSkeleton`), and a route the router commits
 * after it lands after it, so the first title bar was the copy's. The copy goes as soon as the page
 * is in, its observed bar was then 0 px tall, and the views' bar stuck at the top of the screen,
 * under the title bar, for as long as the task stayed open. A bar that is not drawn (its route
 * hidden while the copy is up) publishes nothing: the observer answers again once it is drawn.
 */
function usePublishedHeaderHeight(inside: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const header = inside.current
      ?.closest('[data-slot="task-page"]')
      ?.querySelector<HTMLElement>('[data-slot="page-header"]');
    if (!header) return;
    const root = document.documentElement;
    const publish = () => {
      if (header.offsetHeight === 0) return;
      root.style.setProperty("--app-page-header-h", `${header.offsetHeight}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--app-page-header-h");
    };
  }, [inside]);
}
