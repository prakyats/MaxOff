"use client";

import { ChevronLeftIcon, ChevronRightIcon, SlidersHorizontalIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

import { cn } from "@/core/lib/utils";
import { addISTDays, formatIST, istDayStart, type ISODate } from "@/core/time";
import { ViewLink } from "@/core/ui/composites/view-link";
import { markLive } from "@/core/ui/navigation/attributes";
import { dropViewAddress, replaceViewAddress } from "@/core/ui/navigation/view-address";
import {
  afterBackOut,
  closeOverlaysThen,
  hasOpenOverlay,
  whenOnPageEntry,
} from "@/core/ui/overlay/overlay-history";
import { useIsDesktop } from "@/core/ui/viewport/use-desktop";

import {
  CALENDAR_VIEWS,
  type CalendarDay,
  type CalendarQuery,
  type CalendarScope,
  type CalendarView,
  calendarHref,
  dayHeading,
  emptyDay,
  filterCount,
  type MonthGrid as Grid,
  monthLabel,
  monthOf,
  openingDay,
  weekLabel,
  weekOf,
} from "../domain/calendar";
import type { CrewSource } from "../domain/crew";
import { shortcutFor } from "../domain/laptop";
import {
  type CalendarSize,
  directionOf,
  handleLabel,
  handleNext,
  OPENING_SIZE,
  sizeAfter,
  stepDate,
  swipeOf,
} from "../domain/size";
import {
  type CalendarShow,
  parseShow,
  SHOW_STORAGE_KEY,
  shownDay,
  showsSwitch,
} from "../domain/show";
import { dayLabel } from "../domain/strips";
import { AllDayChips, DayDetail, eventLink } from "./day-detail";
import type { FilterChoices } from "./filters-sheet";
import { useHeaderFit, useLeaveFit } from "./leave-fit";
import { MonthGrid } from "./month-grid";
import { ShowControl } from "./show-control";
import { Timeline, weekdayHeading } from "./timeline";

/** The sheets load after the page, on their first opening (ARCHITECTURE §19). */
const DaySheet = dynamic(() => import("./day-sheet").then((module) => module.DaySheet), {
  ssr: false,
});
/**
 * The Owner's and Admins' day, Day and Week (v6.0: the Crew's Busy / On leave / Free) in their own
 * chunk: in the server's HTML, so nothing moves, but outside the first-load JS, which Crew (who
 * get none of it) share; the route's budget is never raised (ARCHITECTURE §19).
 */
const CrewViews = dynamic(() => import("./people-views").then((module) => module.CrewViews));
const FiltersSheet = dynamic(
  () => import("./filters-sheet").then((module) => module.FiltersSheet),
  { ssr: false },
);

const VIEW_LABELS: Record<CalendarView, string> = { day: "Day", week: "Week", month: "Month" };

/** This device's All · Tasks · Client work choice; "all" when storage is unavailable. */
function storedShow(): CalendarShow {
  try {
    return parseShow(window.localStorage.getItem(SHOW_STORAGE_KEY));
  } catch {
    return "all";
  }
}

function rememberShow(show: CalendarShow): void {
  try {
    window.localStorage.setItem(SHOW_STORAGE_KEY, show);
  } catch {
    // Storage is unavailable (a private window, blocked site data): the choice lasts this visit.
  }
}

const ICON_BUTTON =
  "focus-visible:ring-ring text-muted-foreground hover:text-foreground active:bg-muted flex size-11 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2";

/**
 * The calendar (6.4b "Calendar rework"; Kickoff 6 decision 25, PRODUCT §4.8; decision 13 decides
 * what each role's days hold, the page reads them).
 *
 * **Phone** (below 768px): one calendar, no Day/Week/Month control. Three snap sizes (the week
 * strip with the day's detail; the compact month with thin bars and the detail, the opening size,
 * today selected; the full month with labelled strips), changed by a vertical swipe on the
 * calendar or on the 44px handle under it, or by tapping the handle. Left and right swipes (and
 * the header's arrows) move a week or a month; a tap selects a day, or in the full month opens the
 * day sheet. The header, one row at every phone width (option A, owner 23 Oct): ‹, the month's
 * name, ›, Today (a calendar icon with today's number), the Owner's and Admins' `All ▾` and
 * Filters as a 44 px icon (a dot while a filter is on). The full month fits the screen above the bottom bar (the owner's phone walk,
 * 2026-10-08; `data-fit-viewport="phone"`, globals.css); in the week and the compact month the
 * day under the calendar is part of the page, which scrolls (PP-light-4, V5b): its timeline draws
 * only the hours around the day's events and has no scroll of its own.
 *
 * **The Owner and Admins since v6.0 ("Admin calendar"):** no hour timeline. The phone's day is
 * rows with the Crew's Busy / On leave / Free under them and "+ New task on ‹day›" pinned above
 * the bottom bar; the laptop's Day is the day beside a Crew card and its Week a table, one row a
 * day (`CrewViews`, its own chunk); both are part of the page, which scrolls. What follows about
 * timelines is Crew's.
 *
 * **Laptop** (768px and up): Day · Week · Month, opening on Month; Week and Day are hour
 * timelines that fill the viewport below the page's header (no page scroll, one scroll inside:
 * `data-fit-viewport="laptop"`, globals.css), opening at 08:00 or now; a month day, a week's heading or a
 * "Due · N" opens the day's popup (a compact agenda, "Open day"). The keyboard: ← and → move, T
 * goes to today, D, W and M switch the view (never in a field, with a modifier key or while an
 * overlay is open). The owner's laptop changes of 2026-10-08.
 *
 * The size, the selected day and the filters are **view state** (ARCHITECTURE §14.2 d): a day in
 * the month already read changes on the tap and writes the address by replace
 * (`replaceViewAddress`); another month, a view or a filter replaces the address through the
 * router; nothing adds history, so one back leaves the calendar (or closes the sheet on top).
 * Pull to refresh is off here (its swipes are the calendar's); refresh on return and Realtime
 * stay. Reduced motion: the size changes at once.
 */
export type DayActionLook = boolean | "bar" | "card";

export function CalendarScreen({
  today,
  query,
  scope,
  grid,
  days,
  crew,
  choices,
  openingHour,
  dayAction,
  quickAdd,
}: {
  today: ISODate;
  query: CalendarQuery;
  scope: CalendarScope;
  grid: Grid;
  days: readonly CalendarDay[];
  /** The Crew on each day read (the Owner and Admins: Busy, On leave, Free); null for Crew. */
  crew: CrewSource | null;
  choices: FilterChoices;
  /**
   * Where a laptop timeline opens on another day than today: the working day's start (owner's
   * audit, 19 Dec 2026: the grid started at 8 am, two hours before anyone works).
   */
  openingHour: number;
  /**
   * The route's action for a day (New task on it, or Suggest a task), or none: a pill in Crew's
   * phone day and the laptop's day dialog, the pinned row (`true`) at the foot of Crew's laptop
   * Day and a phone's day sheet (v1.9 W5); for the Owner and Admins (v6.0) the phone day's pinned
   * bar (`"bar"`) and the laptop Day's Crew card (`"card"`).
   */
  dayAction: ((date: ISODate, look?: DayActionLook) => ReactNode) | null;
  /** The laptop month's "+" in a day's box (PP-calendar-13: New task on it), or none. */
  quickAdd: ((date: ISODate) => ReactNode) | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [size, setSize] = useState<CalendarSize>(OPENING_SIZE);
  const params = useSearchParams();
  const address = params.get("date");
  const standing = params.toString();
  const [selected, setSelected] = useState<ISODate>(() => openingDay(query, address, today));
  const [shownDate, setShownDate] = useState<ISODate>(query.date);
  // A link to this same screen was pressed (Calendar in the bar): the address it was pressed on.
  const [linkedFrom, setLinkedFrom] = useState<string | null>(null);
  const [sheetDate, setSheetDate] = useState<ISODate | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The address when the filters opened: the close writes the page's entry only if it changed.
  const filtersOpenedAt = useRef<string | null>(null);
  // A day chosen in the month read whose address is still to be written (`replaceViewAddress` waits
  // for a read under way): the `date` it will hold (none for today), and the address and view it was
  // chosen on. Whatever changes those (a row of the week, "Open day", a link) has its own day.
  const [chosen, setChosen] = useState<{
    date: ISODate;
    param: string | null;
    from: string | null;
    view: CalendarQuery["view"];
  } | null>(null);
  const unwritten =
    chosen !== null &&
    chosen.param !== address &&
    chosen.from === address &&
    chosen.view === query.view
      ? chosen
      : null;
  if (chosen !== null && unwritten === null) setChosen(null);
  // A new address from the server (another month, a view, a filter) brings its own day. An answer
  // asked for before the last tap (a live update, a refresh on return) does not: it carries the day
  // chosen before, and threw the person back to it (26 Dec 2026).
  if (shownDate !== query.date) {
    setShownDate(query.date);
    setSelected(
      unwritten !== null && monthOf(unwritten.date) === monthOf(query.date)
        ? unwritten.date
        : openingDay(query, address, today),
    );
  }
  // The link has landed: the day is its address's, also where the server's day is the one it gave last. Only a link
  // says so. An address also changes under a day chosen by hand (Back out of a sheet that took the day's address, the
  // filters' close), and that day stays (28 Dec 2026).
  if (linkedFrom !== null && linkedFrom !== standing) {
    setLinkedFrom(null);
    setChosen(null);
    setSelected(openingDay(query, address, today));
  }
  // All · Tasks · Client work (SCOPE §6): the Owner's and Admins'; a view control, so it is state,
  // never the address or history (§14.2), and this device remembers it.
  const switchable = showsSwitch(scope);
  const [show, setShow] = useState<CalendarShow>("all");
  useEffect(() => {
    if (!switchable) return;
    // Read after mount only: the server's HTML cannot know this device's choice.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the choice lives in this browser only
    setShow(storedShow());
  }, [switchable]);
  function chooseShow(next: CalendarShow) {
    setShow(next);
    rememberShow(next);
  }
  const byDate = useMemo(
    () => new Map(days.map((day) => [day.date, switchable ? shownDay(day, show) : day])),
    [days, show, switchable],
  );
  const dayOf = (date: ISODate) => byDate.get(date) ?? emptyDay(date);
  const view: CalendarView = query.view ?? "month";
  const count = filterCount(query);
  // Week and Day fit the viewport on a laptop (one scroll, inside the timeline). On the phone only
  // the full month fits it (`data-fit-viewport="phone"` below; PP-light-4).
  // The Owner's and Admins' Day and Week (v6.0) are part of the page, which scrolls.
  const fit = view !== "month" && !crew;
  // The leave labels never truncate (v1.8, owner 23 Oct; the phone's full month too, owner #89
  // comment 6370526089): each picks its wording.
  const laptopRef = useRef<HTMLDivElement>(null);
  useLeaveFit(laptopRef);
  const phoneRef = useRef<HTMLDivElement>(null);
  useLeaveFit(phoneRef);
  const phoneHeaderRef = useRef<HTMLDivElement>(null);
  useHeaderFit(phoneHeaderRef);
  const isDesktop = useIsDesktop();
  const desktop = isDesktop === true;

  /**
   * Moves the selected day: in the month read, at once; another month through the router. While
   * a move is still under way (`pending`), the month on screen is not the one the calendar is
   * heading to, so every day goes through the router: its move replaces the one under way.
   * Written by hand instead, the address waited for that move, which then landed and took the
   * selected day with it (Next, then Today before the next month had arrived, stayed on the next
   * month: main CI run 37792867778, calendar.spec:240 [mobile]).
   */
  function go(date: ISODate) {
    const href = calendarHref({ ...query, date }, today);
    setLinkedFrom(null);
    setSelected(date);
    if (!pending && monthOf(date) === grid.month) {
      setChosen({
        date,
        param: date === today ? null : date,
        from: address,
        view: query.view,
      });
      replaceViewAddress(href);
    } else {
      setChosen(null);
      dropViewAddress();
      startTransition(() => router.replace(href, { scroll: false }));
    }
  }

  /**
   * Replaces the address once every overlay entry is backed out: the sheet's own
   * (`closeOverlaysThen`), then any spent one under it, such as a select's sheet inside the
   * filters (`whenOnPageEntry`). A replace that ran earlier was undone by the last step back
   * (Next restored the page entry's old address); now the page's own entry keeps it and one
   * back still leaves the calendar.
   */
  function replaceOnPageEntry(href: string) {
    closeOverlaysThen(() =>
      whenOnPageEntry(() => {
        // Out of the popstate's own dispatch, so Next's restore of the entry comes first.
        window.setTimeout(() => startTransition(() => router.replace(href, { scroll: false })), 0);
      }),
    );
  }

  /**
   * A filter chosen in the sheet shows at once (owner's audit, 19 Dec 2026): the address is
   * replaced on the sheet's entry (its marker survives a replace, `overlay-history.ts`).
   */
  function applyFilters(next: CalendarQuery) {
    const href = calendarHref({ ...next, date: selected }, today);
    // After the choice's own select has closed and backed its entry out (its close is queued
    // behind this call): replaced before that back landed, the select stayed counted as open.
    // Each step out of the current dispatch, so Next's restore of an entry comes first.
    window.setTimeout(() =>
      afterBackOut(() =>
        window.setTimeout(() => startTransition(() => router.replace(href, { scroll: false }))),
      ),
    );
  }

  /** The filters as the sheet closed with them, written on the page's own entry when changed. */
  function closeFilters(next: CalendarQuery) {
    setFiltersOpen(false);
    const href = calendarHref({ ...next, date: selected }, today);
    if (href === filtersOpenedAt.current) return;
    replaceOnPageEntry(href);
  }

  function openFilters() {
    filtersOpenedAt.current = calendarHref({ ...query, date: selected }, today);
    setFiltersOpen(true);
  }

  /** "Open day" (the laptop's day dialog): the dialog backs out, then the Day view replaces. */
  function openDay(date: ISODate) {
    replaceOnPageEntry(calendarHref({ ...query, view: "day", date }, today));
  }

  // The laptop's step follows its view: a day, a week or a month.
  const laptopStep = (direction: -1 | 1) =>
    view === "day"
      ? addISTDays(selected, direction)
      : view === "week"
        ? addISTDays(selected, 7 * direction)
        : stepDate(selected, 2, direction, today);

  /**
   * A view of the laptop's, as view state (replace, never history; §14.2 d); a row of the Week
   * table opens the Day view on its day the same way.
   */
  function switchView(next: CalendarView, date: ISODate = selected) {
    if (next === view) return;
    const href = calendarHref({ ...query, view: next, date }, today);
    startTransition(() => router.replace(href, { scroll: false }));
  }

  // A press on a link to this same screen, wherever it stands (the bar, the sidebar). One to the address already here
  // changes no address, so its day shows at once, and a day still waiting for its address gives way.
  const linked = useRef<(to: URL) => void>(() => undefined);
  useEffect(() => {
    linked.current = (to) => {
      if (to.search !== window.location.search) {
        setLinkedFrom(standing);
        return;
      }
      setChosen(null);
      dropViewAddress();
      setSelected(openingDay(query, address, today));
    };
  });
  useEffect(() => {
    const listener = (event: globalThis.MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      // A view control's link (`ViewLink`) carries the day chosen with it.
      if (!link?.href || link.hasAttribute("data-view-link")) return;
      const to = new URL(link.href);
      if (to.origin + to.pathname === window.location.origin + window.location.pathname && !to.hash)
        linked.current(to);
    };
    window.addEventListener("click", listener, true);
    return () => window.removeEventListener("click", listener, true);
  }, []);

  // The laptop's keyboard (the owner's 2026-10-08 changes). Read through a ref, so the listener
  // is added once per layout and always acts on the screen as it is now.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      const shortcut = shortcutFor({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        inField:
          target?.closest(
            'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="combobox"], [role="listbox"], [role="menu"]',
          ) != null,
        overlayOpen: hasOpenOverlay() || sheetDate !== null || filtersOpen,
      });
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut.kind === "move") go(laptopStep(shortcut.direction));
      else if (shortcut.kind === "today") go(today);
      else switchView(shortcut.view);
    };
  });
  useEffect(() => {
    if (!desktop) return;
    const listener = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [desktop]);

  const action = (date: ISODate, look?: DayActionLook) =>
    dayAction ? dayAction(date, look) : null;

  // The phone's swipes, on the calendar (the grid or the strip) and on the handle under it:
  // vertical grows or shrinks, sideways moves a week or a month. A swipe that starts on the day's
  // timeline is the timeline's own scroll and never resizes. A swipe is not a tap: the click it
  // would end in is dropped. Once the finger has travelled a swipe's length the gesture is held
  // (pointer capture), so it ends here even when the finger lifts over the detail below; a shorter
  // wobble stays a tap on the day under it.
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  function onPointerDown(event: PointerEvent<HTMLElement>) {
    start.current = { x: event.clientX, y: event.clientY };
    swiped.current = false;
  }
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const from = start.current;
    if (!from || event.currentTarget.hasPointerCapture(event.pointerId)) return;
    if (swipeOf(event.clientX - from.x, event.clientY - from.y) === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const swipe = swipeOf(event.clientX - from.x, event.clientY - from.y);
    if (!swipe) return;
    swiped.current = true;
    const direction = directionOf(swipe);
    if (direction === null) setSize((current) => sizeAfter(current, swipe));
    else go(stepDate(selected, size, direction, today));
  }
  const swipes = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => {
      start.current = null;
    },
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!swiped.current) return;
      swiped.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };

  function tapDay(date: ISODate) {
    if (size === 3) {
      if (monthOf(date) !== grid.month) {
        go(date);
        return;
      }
      // The sheet's entry goes on top: the address is not rewritten under it (back would bring
      // the old one back); the day is the sheet's, the selection follows it on screen.
      setLinkedFrom(null);
      setSelected(date);
      setSheetDate(date);
      return;
    }
    go(date);
  }

  const week = weekOf(selected);
  const weekDays = Array.from({ length: 7 }, (_, offset) => dayOf(addISTDays(week.from, offset)));
  const filtersButton = (
    <button
      type="button"
      onClick={openFilters}
      data-slot="calendar-filters-button"
      data-count={count}
      data-narrowed={count > 0 ? "" : undefined}
      className={cn(
        "pressable focus-visible:ring-ring border-button-line bg-button-fill hover:bg-button-fill-hover rounded-button flex min-h-11 shrink-0 items-center gap-1.5 border px-3 text-sm font-medium outline-none focus-visible:ring-2 md:min-h-(--button-h)",
        // Real filters hide work: the red outline (the ADR-0015 amendment of 2026-10-23, v1.9 W9).
        count > 0 && "border-destructive",
      )}
    >
      <SlidersHorizontalIcon className="size-4" aria-hidden />
      {count > 0 ? `Filters · ${count}` : "Filters"}
    </button>
  );
  // The phone header's Filters (option A, owner 23 Oct): a 44 px icon button; while a filter is on
  // (v1.9 W9, the approved sample §9) it is outlined red and shows "·n" beside the icon, in the same
  // 44 px; its name says how many.
  const phoneFilters = (
    <button
      type="button"
      onClick={openFilters}
      data-slot="calendar-filters-button"
      data-count={count}
      data-narrowed={count > 0 ? "" : undefined}
      aria-label={count > 0 ? `Filters · ${count} on` : "Filters"}
      className={cn(
        "pressable gap-px border border-transparent",
        ICON_BUTTON,
        count > 0 && "border-destructive text-foreground",
      )}
    >
      <SlidersHorizontalIcon className="size-4" aria-hidden />
      {count > 0 ? (
        <span aria-hidden data-slot="calendar-filters-count" className="text-xs font-semibold">
          ·{count}
        </span>
      ) : null}
    </button>
  );
  // Today is inactive while the period on screen already holds today (the owner, 22 Oct): the
  // phone's week or month, the laptop's day, week or month. Dimmed, `aria-disabled` and out of
  // the tab order; it wakes as soon as another period is shown.
  const weekHasToday = week.from <= today && today <= week.to;
  const phoneHasToday = size === 1 ? weekHasToday : monthOf(selected) === monthOf(today);
  const laptopHasToday =
    view === "day"
      ? selected === today
      : view === "week"
        ? weekHasToday
        : grid.month === monthOf(today);
  const inactive = (onScreen: boolean) =>
    onScreen
      ? { "aria-disabled": true, tabIndex: -1, onClick: undefined }
      : { onClick: () => go(today) };
  const todayButton = (
    <button
      type="button"
      {...inactive(phoneHasToday)}
      data-slot="calendar-today"
      aria-label={`Today, ${formatIST(istDayStart(today), "EEEE d MMMM")}`}
      className={cn(
        "pressable",
        ICON_BUTTON,
        "aria-disabled:pointer-events-none aria-disabled:opacity-40",
      )}
    >
      <span
        aria-hidden
        className="border-foreground relative flex h-6 w-6 flex-col items-center justify-end rounded-sm border-2 pb-px text-xs leading-none font-semibold tabular-nums"
      >
        <span className="bg-foreground absolute inset-x-0 top-0 h-1" />
        {formatIST(istDayStart(today), "d")}
      </span>
    </button>
  );

  const laptopLabel =
    view === "day"
      ? dayHeading(selected, today)
      : view === "week"
        ? weekLabel(week)
        : monthLabel(grid.month);
  const unit = view === "day" ? "day" : view === "week" ? "week" : "month";

  return (
    <div
      data-slot="calendar"
      data-pending={pending ? "" : undefined}
      aria-busy={pending || undefined}
      className={cn(
        // Phone: the full month grows into the route's column (`data-fit-viewport="phone"`,
        // globals.css).
        "flex min-w-0 flex-col gap-3 transition-opacity max-md:grow max-md:basis-0",
        fit && "md:min-h-0 md:flex-1",
        pending && "opacity-70",
      )}
    >
      {/* Phone ------------------------------------------------------------------------------ */}
      <div
        ref={phoneRef}
        data-slot="calendar-phone"
        data-size={size}
        // The full month fits the screen above the bottom bar (the owner's phone walk,
        // 2026-10-08). The week and the compact month are part of the page (PP-light-4, V5b): the
        // day under them never scrolls inside the page; the page scrolls, and the day's last row
        // (+ New task on the day) clears the bottom bar by main's own bottom space.
        data-fit-viewport={size === 3 ? "phone" : undefined}
        className="flex min-w-0 grow basis-0 flex-col gap-1 md:hidden"
      >
        {/* One row at every phone width (option A, owner 23 Oct): ‹ · the month · › · Today ·
            All ▾ · Filters; where "Client work ▾" would not fit, it says "Client ▾". */}
        <div
          ref={phoneHeaderRef}
          data-slot="calendar-header"
          // Wraps only at very large system text (a second line beats anything cut).
          className="group/header flex min-w-0 flex-wrap items-center gap-1 data-[fit=snug]:gap-0 data-[fit=tight]:gap-0"
        >
          <button
            type="button"
            onClick={() => go(stepDate(selected, size, -1, today))}
            data-slot="calendar-prev"
            aria-label={size === 1 ? "Previous week" : "Previous month"}
            className={cn("pressable", ICON_BUTTON)}
          >
            <ChevronLeftIcon className="size-4" aria-hidden />
          </button>
          <h2
            data-slot="calendar-month-label"
            aria-live="polite"
            aria-label={monthLabel(monthOf(selected))}
            // One line, the short month ("Oct 2026"), so the header stays one compact row.
            className="flex-1 text-base font-semibold whitespace-nowrap"
          >
            {formatIST(istDayStart(monthOf(selected)), "MMM")}
            <span className="group-data-[fit=tight]/header:hidden">
              {formatIST(istDayStart(monthOf(selected)), " yyyy")}
            </span>
          </h2>
          <button
            type="button"
            onClick={() => go(stepDate(selected, size, 1, today))}
            data-slot="calendar-next"
            aria-label={size === 1 ? "Next week" : "Next month"}
            className={cn("pressable", ICON_BUTTON)}
          >
            <ChevronRightIcon className="size-4" aria-hidden />
          </button>
          {todayButton}
          {switchable && isDesktop !== true ? (
            <ShowControl show={show} onShow={chooseShow} className="min-h-11 pr-1 pl-2" />
          ) : null}
          {phoneFilters}
        </div>
        <div
          data-slot="calendar-area"
          {...swipes}
          className={cn(
            "flex min-w-0 touch-none flex-col select-none",
            size === 3 && "min-h-80 grow basis-0",
          )}
        >
          {size === 1 ? (
            <ol
              aria-label="Week"
              data-slot="calendar-week-strip"
              className="grid grid-cols-7 gap-1"
            >
              {weekDays.map((day) => {
                const chosen = day.date === selected;
                const busy =
                  day.holiday !== null ||
                  day.events.length +
                    day.busy.length +
                    day.leave.length +
                    day.due.length +
                    day.items.length >
                    0;
                return (
                  <li key={day.date} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => tapDay(day.date)}
                      ref={markLive}
                      data-hold-tap={`strip:${day.date}`}
                      data-slot="calendar-strip-day"
                      data-date={day.date}
                      aria-pressed={chosen}
                      aria-current={day.date === today ? "date" : undefined}
                      aria-label={dayLabel(day, today)}
                      className={cn(
                        "pressable focus-visible:ring-ring flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1.5 outline-none focus-visible:ring-2",
                        // PP-calendar-1 (V5b): the chosen day is the only outlined box (PP-phone-3),
                        // today the red circle on its date and its box one surface step up with
                        // no shadow (PP-calendar-15, FINAL 4); PP-calendar-4: the weekly off muted
                        // and tinted.
                        // Today is never also outlined (the design gate, 23 Oct; kept on the
                        // phone by the owner's correction of 23 Oct).
                        chosen && day.date !== today
                          ? "border-foreground"
                          : "border-border/60 active:bg-muted/60",
                        day.date === today ? "bg-today" : day.weeklyOff ? "bg-off-day" : "bg-card",
                      )}
                    >
                      <span className="text-muted-foreground text-xs leading-4 uppercase">
                        {formatIST(istDayStart(day.date), "EEE")}
                      </span>
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full text-sm leading-5 font-semibold tabular-nums",
                          day.weeklyOff && "text-muted-foreground",
                          day.date === today &&
                            "bg-destructive-solid text-destructive-solid-foreground",
                        )}
                      >
                        {formatIST(istDayStart(day.date), "d")}
                      </span>
                      <span
                        aria-hidden
                        className={cn(
                          "size-1.5 rounded-full",
                          busy ? "bg-foreground" : "bg-transparent",
                        )}
                      />
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <MonthGrid
              grid={grid}
              days={byDate}
              today={today}
              selected={selected}
              density={size === 2 ? "compact" : "full"}
              onDay={tapDay}
              className={cn(size === 3 && "flex-1", "motion-safe:animate-in motion-safe:fade-in-0")}
            />
          )}
        </div>
        <button
          type="button"
          onClick={() => setSize((current) => handleNext(current))}
          {...swipes}
          ref={markLive}
          data-hold-tap="calendar-handle"
          data-slot="calendar-handle"
          aria-label={handleLabel(size)}
          className="pressable-row focus-visible:ring-ring text-muted-foreground flex min-h-11 w-full shrink-0 touch-none items-center justify-center gap-2 rounded-lg text-xs outline-none focus-visible:ring-2"
        >
          <span aria-hidden className="bg-muted-foreground/50 h-1 w-10 rounded-full" />
          <span>{handleLabel(size)}</span>
        </button>
        {size === 3 ? null : crew ? (
          <CrewViews
            part="phone"
            days={weekDays}
            selected={selected}
            today={today}
            crew={crew}
            filtered={count > 0 || show !== "all"}
            action={action(selected, "bar")}
            onDay={go}
          />
        ) : (
          <DayDetail
            day={dayOf(selected)}
            today={today}
            action={action(selected)}
            timeline
            inPage
            headingId="calendar-phone-day"
          />
        )}
      </div>

      {/* Laptop ----------------------------------------------------------------------------- */}
      <div
        ref={laptopRef}
        data-slot="calendar-laptop"
        data-view={view}
        data-fit-viewport={fit ? "laptop" : undefined}
        className={cn("hidden min-w-0 flex-col gap-3 md:flex", fit && "md:min-h-0 md:flex-1")}
      >
        <div
          data-slot="calendar-controls"
          // One row where it fits, else two (v1.8 calendar toolbar, owner #89): Day · Week · Month,
          // "‹ month ›" and Today, then All ▾ and Filters under them. The browser wraps by the
          // parts' own widths (nothing shrinks); only below that, the pager under the view control.
          className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2"
        >
          <div
            data-slot="calendar-controls-main"
            className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
          >
            <nav
              aria-label="Calendar view"
              data-slot="calendar-view"
              data-current={view}
              className="bg-muted grid w-72 shrink-0 grid-cols-3 gap-1 rounded-lg p-1"
            >
              {CALENDAR_VIEWS.map((option) => (
                <ViewLink
                  key={option}
                  href={calendarHref({ ...query, view: option, date: selected }, today)}
                  scroll={false}
                  aria-current={view === option ? "page" : undefined}
                  className={cn(
                    "focus-visible:ring-ring rounded-segment flex min-h-8 items-center justify-center px-2 text-sm font-medium outline-none select-none focus-visible:ring-2",
                    view === option
                      ? "bg-segment text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {VIEW_LABELS[option]}
                </ViewLink>
              ))}
            </nav>
            {/* PP-calendar-15: the arrows around the period's name, "‹ October 2026 ›", then Today;
              Filters alone at the right. */}
            <div data-slot="calendar-pager" className="flex shrink-0 items-center gap-2">
              <div
                role="group"
                aria-label={`Move by ${unit}`}
                className="flex items-center gap-0.5"
              >
                <button
                  type="button"
                  onClick={() => go(laptopStep(-1))}
                  aria-label={`Previous ${unit}`}
                  className={cn("pressable", ICON_BUTTON, "size-8")}
                >
                  <ChevronLeftIcon className="size-4" aria-hidden />
                </button>
                <h2
                  data-slot="calendar-pager-label"
                  aria-live="polite"
                  className="px-1 text-base font-semibold whitespace-nowrap"
                >
                  {laptopLabel}
                </h2>
                <button
                  type="button"
                  onClick={() => go(laptopStep(1))}
                  aria-label={`Next ${unit}`}
                  className={cn("pressable", ICON_BUTTON, "size-8")}
                >
                  <ChevronRightIcon className="size-4" aria-hidden />
                </button>
              </div>
              <button
                type="button"
                {...inactive(laptopHasToday)}
                data-slot="calendar-today-laptop"
                className="pressable focus-visible:ring-ring border-button-line bg-button-fill hover:bg-button-fill-hover rounded-button flex min-h-(--button-h) items-center border px-3 text-sm font-medium outline-none focus-visible:ring-2 aria-disabled:pointer-events-none aria-disabled:opacity-40"
              >
                Today
              </button>
            </div>
          </div>
          {/* The laptop's All ▾ (v1.8 calendar toolbar, owner 23 Oct) beside Filters, at the right of
              the row, or of a second row of their own; once the page knows which layout it is, only
              that layout's menu is drawn. */}
          <div
            data-slot="calendar-controls-side"
            className="ml-auto flex shrink-0 items-center gap-2"
          >
            {switchable && isDesktop !== false ? (
              <ShowControl show={show} onShow={chooseShow} />
            ) : null}
            {filtersButton}
          </div>
        </div>
        {view === "month" ? (
          <MonthGrid
            grid={grid}
            days={byDate}
            today={today}
            selected={null}
            density="laptop"
            waitingMark={scope !== "staff"}
            add={quickAdd}
            onDay={(date) => {
              if (monthOf(date) !== grid.month) go(date);
              else setSheetDate(date);
            }}
          />
        ) : crew ? (
          <CrewViews
            part={view}
            days={weekDays}
            selected={selected}
            today={today}
            crew={crew}
            filtered={count > 0 || show !== "all"}
            action={view === "day" ? action(selected, "card") : null}
            onDay={view === "day" ? go : (date) => switchView("day", date)}
          />
        ) : view === "week" ? (
          <Timeline
            days={weekDays}
            today={today}
            openingHour={openingHour}
            header={(day) => {
              const heading = weekdayHeading(day.date);
              return (
                <button
                  type="button"
                  onClick={() => setSheetDate(day.date)}
                  data-slot="calendar-week-day"
                  data-date={day.date}
                  aria-label={dayLabel(day, today)}
                  className={cn(
                    "pressable focus-visible:ring-ring hover:bg-muted flex w-full flex-col items-center rounded-md py-1 outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    day.date === today && "font-semibold",
                  )}
                >
                  <span className="text-muted-foreground text-xs uppercase">{heading.weekday}</span>
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
                      day.weeklyOff && "text-muted-foreground",
                      day.date === today &&
                        "bg-destructive-solid text-destructive-solid-foreground",
                    )}
                  >
                    {heading.day}
                  </span>
                </button>
              );
            }}
            allDay={(day) => (
              <AllDayChips
                day={day}
                today={today}
                dueAsChip
                fitLeave
                onDue={() => setSheetDate(day.date)}
              />
            )}
            eventLink={eventLink}
            laptop
            className="border-border rounded-lg border"
          />
        ) : (
          <div
            data-slot="calendar-day-view"
            className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_20rem] grid-rows-[minmax(0,1fr)] gap-4"
          >
            <Timeline
              days={[dayOf(selected)]}
              today={today}
              openingHour={openingHour}
              allDay={(day) => (
                <AllDayChips
                  day={day}
                  today={today}
                  dueAsChip
                  fitLeave
                  onDue={() => setSheetDate(day.date)}
                />
              )}
              eventLink={eventLink}
              laptop
              // v1.9 W5: the day's action pinned at the foot of its timeline, under the hours'
              // scroll; none on a past day or on today from 11:59 pm IST.
              footer={action(selected, true)}
              className="border-border rounded-lg border"
            />
            {/* The day's side panel: the timeline's height, its own scroll when the day is full. */}
            <div data-slot="calendar-day-side" className="min-h-0 min-w-0 overflow-y-auto">
              <DayDetail
                day={dayOf(selected)}
                today={today}
                action={null}
                timeline={false}
                headingId="calendar-laptop-day"
              />
            </div>
          </div>
        )}
      </div>

      {sheetDate ? (
        <DaySheet
          day={dayOf(sheetDate)}
          today={today}
          crew={crew}
          action={action(sheetDate)}
          pinned={action(sheetDate, true)}
          footer={
            <button
              type="button"
              data-slot="calendar-open-day"
              className="pressable focus-visible:ring-ring border-button-line bg-button-fill hover:bg-button-fill-hover rounded-button hidden min-h-(--button-h) items-center border px-3 text-sm font-medium outline-none focus-visible:ring-2 md:inline-flex"
              onClick={() => openDay(sheetDate)}
            >
              Open day
            </button>
          }
          onClose={() => setSheetDate(null)}
        />
      ) : null}
      {filtersOpen ? (
        <FiltersSheet
          query={{ ...query, date: selected }}
          scope={scope}
          choices={choices}
          onApply={applyFilters}
          onClose={closeFilters}
        />
      ) : null}
    </div>
  );
}
