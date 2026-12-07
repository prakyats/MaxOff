import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { formatRupees } from "@/core/lib/rupees";
import { cn } from "@/core/lib/utils";
import { captureException } from "@/core/observability/capture";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { GlanceBar, GlanceRing } from "@/core/ui/composites/glance";
import { OnHoldBadge } from "@/core/ui/composites/status-badge";
import { ViewLink } from "@/core/ui/composites/view-link";
import { Button } from "@/core/ui/primitives/button";

import {
  barShare,
  CATEGORY_CHIP_LABELS,
  CATEGORY_FILTER_LABELS,
  CATEGORY_FILTERS,
  type CategoryFilter,
  type CategoryRow,
  type ClientGroup,
  clientNotes,
  clientScale,
  lineBilling,
  lineFigure,
  lineHref,
  lineKey,
  lineNotes,
  lineStatus,
  markAllLabel,
  moneyGlance,
  moneyParts,
  monthSwitcher,
  remainingOpen,
  type RevenueException,
  revenueHref,
  type RevenueLine,
  type RevenueMonth,
  revenueView,
  type RevenueView,
  type Totals,
} from "../domain/revenue";
import {
  type ClosedRevenueView,
  closedRevenueMonth,
  closedRevenueView,
  type SnapshotRevenue,
} from "../domain/closed-month";
import { type CloseLink, closeHref, closeLink } from "../domain/month-close-view";

import { BillingRetry } from "./billing-retry";
import { BillingSheetButton } from "./billing-sheet-button";
import {
  REVENUE_BAR,
  REVENUE_CARD,
  REVENUE_CATEGORY_ROW,
  REVENUE_CLIENT_HEAD,
  REVENUE_FILTER,
  REVENUE_GLANCE,
  REVENUE_GLANCE_BAND,
  REVENUE_GLANCE_FIGURES,
  REVENUE_FILTER_CELL,
  REVENUE_LINE,
  REVENUE_LINE_FIGURE,
  REVENUE_LINE_TEXT,
  REVENUE_PAGE,
  REVENUE_PAGER,
  REVENUE_SECTION,
  MONEY_FILLS,
  MONEY_NAMES,
} from "./revenue-layout";

/**
 * An ended month's snapshot versions, the latest one's revenue section and the organization's
 * first priced month (`readMonthSnapshots`).
 */
type MonthSnapshots = {
  versions: readonly { version: number; closedAt: string }[];
  latest: SnapshotRevenue | null;
  firstPricedMonth: string | null;
};

const ROW_FOCUS =
  "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";

/**
 * The Owner's **Revenue** page (9.2, v2.1 "Money in"; PRODUCT §4.9, WORKFLOWS §6): one IST month.
 * First glance: Potential · Achieved · Remaining, with the advances received apart (never inside
 * Achieved) and what needs a look; then each client's lines, each of which opens its project at
 * the Billing section. The month and the category are view controls (`ViewLink`: they replace
 * the entry, so one back leaves the page, ARCHITECTURE §14.2 d).
 *
 * **Owner only**: the route checks `finance.view` before it starts the read, and the read
 * refuses anyone else. A read that fails is this page's own error state with a "Try again"
 * (reported once through the scrubber; no amount is in a message). A server component.
 *
 * **A closed month** (v3.5 U5) shows its latest version's figures in the same layout, each line's
 * billing status now (v2.5's) with the status at close beside it where it differs, and "Changed since close" under
 * the month when the live figures moved; that line opens the close screen, which says what moved.
 * When the snapshot read fails the page shows its error state rather than live figures that could
 * be taken for the saved report.
 */
export async function RevenueReport({
  read,
  category,
  snapshots = null,
  today,
  months,
}: {
  read: Promise<RevenueMonth>;
  /** v3.6: the six month rows, streamed in their own boundary at the page's end. */
  months?: ReactNode;
  category: CategoryFilter;
  /**
   * An ended month's snapshot versions and the latest one's revenue section (v3.5 U4, U5): the
   * month header's "Close month" or "Closed 3 Oct · v1", and a closed month's figures. Null for
   * this month (it cannot be closed yet).
   */
  snapshots?: Promise<MonthSnapshots> | null;
  /** Today in IST (`todayIST()`): "Mark all N billed" marks them on this day by default. */
  today: string;
}) {
  let month: RevenueMonth;
  let ended: MonthSnapshots | null;
  let view: RevenueView;
  let closed: ClosedRevenueView | null = null;
  try {
    [month, ended] = await Promise.all([read, snapshots]);
    // v3.5 U5 (Q12): a closed month draws its latest version's figures; the live read still gives
    // the switcher, today's names, what needs a look, the billing status now and the change check.
    closed = ended?.latest
      ? closedRevenueView(closedRevenueMonth(ended.latest, month), month, category)
      : null;
    view = closed ?? revenueView(month, category);
  } catch (error) {
    captureException(error);
    return (
      <div className={REVENUE_PAGE} data-slot="revenue" data-state="error">
        <div className={REVENUE_CARD}>
          <div className={REVENUE_LINE} role="alert" data-slot="revenue-error">
            <div className={REVENUE_LINE_TEXT}>
              <p className="font-medium">Revenue couldn&apos;t load.</p>
              <p className="text-muted-foreground text-xs">Nothing was changed.</p>
            </div>
            <BillingRetry slot="revenue-retry" />
          </div>
        </div>
      </div>
    );
  }
  const close = ended ? closeLink(month.month, ended.versions, ended.firstPricedMonth) : null;
  const switcher = monthSwitcher(month);
  const href = (next: { month?: string; category?: CategoryFilter }) =>
    revenueHref(
      { month: next.month ?? month.month, category: next.category ?? category },
      month.thisMonth,
    );
  return (
    <div className={REVENUE_PAGE} data-slot="revenue" data-closed={closed ? "" : undefined}>
      <div className={REVENUE_PAGER} role="group" aria-label="Month" data-slot="revenue-month">
        <PagerLink
          href={switcher.previous ? href({ month: switcher.previous }) : null}
          label="Previous month"
        >
          <ChevronLeftIcon aria-hidden />
        </PagerLink>
        <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2">
          <p
            className="min-w-0 text-center text-sm font-medium tabular-nums"
            aria-live="polite"
            data-slot="revenue-month-label"
          >
            {switcher.label}
          </p>
          {close ? <CloseMonthLink link={close} /> : null}
        </div>
        <PagerLink href={switcher.next ? href({ month: switcher.next }) : null} label="Next month">
          <ChevronRightIcon aria-hidden />
        </PagerLink>
      </div>
      {closed?.changed ? (
        <DrillLink
          href={closeHref(month.month)}
          data-slot="revenue-changed"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -mt-2 inline-flex min-h-11 items-center justify-center self-center rounded-md px-2 text-center text-xs font-medium outline-none focus-visible:ring-2 md:min-h-8"
        >
          <span>
            <span className="text-foreground">Changed since close</span>
            <span aria-hidden> · </span>
            <span className="underline underline-offset-4">See Month close</span>
          </span>
        </DrillLink>
      ) : null}

      {/* One line of chips (corrected locked design, 3 Dec 2026): at large text the row scrolls
          sideways inside itself, never the page (data-scroll-x, Kickoff 4 decision 32). */}
      <nav
        aria-label="Category"
        className={REVENUE_FILTER}
        data-slot="revenue-filter"
        data-scroll-x=""
      >
        {CATEGORY_FILTERS.map((option) => (
          <ViewLink
            key={option}
            href={href({ category: option })}
            scroll={false}
            aria-current={option === category ? "page" : undefined}
            // "Extra work" on the chip; the full category name is what assistive tech reads.
            aria-label={
              CATEGORY_CHIP_LABELS[option] === CATEGORY_FILTER_LABELS[option]
                ? undefined
                : CATEGORY_FILTER_LABELS[option]
            }
            className={cn(
              REVENUE_FILTER_CELL,
              "focus-visible:ring-ring outline-none select-none focus-visible:ring-2",
              option === category
                ? "border-foreground bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground active:bg-muted/60",
            )}
          >
            {CATEGORY_CHIP_LABELS[option]}
          </ViewLink>
        ))}
      </nav>

      <div className={REVENUE_CARD} data-slot="revenue-summary">
        <MoneyGlanceBand totals={view.totals} notPricedLines={view.notPricedLines} />
        {view.categories.length > 0 ? (
          <CategoryRows
            rows={view.categories}
            current={category}
            href={(option) => href({ category: option })}
          />
        ) : null}
        {/* v2.5: the month's lines not billed yet, marked billed together (a confirm sheet). */}
        {view.unbilled.length > 0 ? (
          <div className={REVENUE_LINE} data-slot="revenue-mark-all">
            <div className={REVENUE_LINE_TEXT}>
              <p className="text-muted-foreground text-xs">Billing</p>
              <p className="break-words">
                {view.unbilled.length === 1
                  ? "1 line not billed yet"
                  : `${view.unbilled.length} lines not billed yet`}
              </p>
            </div>
            <BillingSheetButton
              label={markAllLabel(view.unbilled.length)}
              slot="revenue-mark-all-billed"
              sheet={{
                kind: "markAll",
                cycleIds: view.unbilled,
                month: switcher.label,
                today,
              }}
            />
          </div>
        ) : null}
        {view.advances.received > 0 || view.advances.returned > 0 ? (
          // The summary card's footer, the locked design's Advances place (owner, 3 Dec 2026).
          <div className="flex min-h-12 items-center px-4 py-2">
            <p className="min-w-0 break-words tabular-nums" data-slot="revenue-advances">
              Advances received{" "}
              <span className="font-medium">{formatRupees(view.advances.received)}</span>
              {view.advances.returned > 0 ? (
                <span className="text-muted-foreground">
                  {" "}
                  · {formatRupees(view.advances.returned)} returned
                </span>
              ) : null}
            </p>
          </div>
        ) : null}
      </div>

      {view.empty ? (
        <EmptyState title="No revenue this month." />
      ) : (
        <>
          {view.exceptions.length > 0 ? <NeedsALook exceptions={view.exceptions} /> : null}
          {view.clients.length > 0 ? (
            <section aria-labelledby="revenue-by-client" className={REVENUE_SECTION}>
              <h2
                id="revenue-by-client"
                className="flex items-baseline justify-between gap-2 text-sm font-medium"
              >
                By client
                <span className="text-muted-foreground text-xs font-normal">
                  achieved of potential
                </span>
              </h2>
              <div className="flex flex-col gap-3">
                {view.clients.map((client) => (
                  <ClientCard
                    key={client.clientId}
                    client={client}
                    scale={clientScale(view.clients)}
                    atClose={closed?.atClose ?? null}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* v3.6 (locked design): the last six months, under By client. */}
      {months}
    </div>
  );
}

/**
 * The month header's way to the close screen (v3.5 Q11; WORKFLOWS §7.1): "Close month" for an
 * ended month not closed yet, "Closed 3 Oct · v1" for a closed one.
 */
function CloseMonthLink({ link }: { link: CloseLink }) {
  return (
    <DrillLink
      href={link.href}
      data-slot="revenue-close-link"
      data-closed={link.closed ? "" : undefined}
      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-1 text-xs font-medium underline underline-offset-4 outline-none focus-visible:ring-2 md:min-h-8"
    >
      {link.label}
    </DrillLink>
  );
}

function PagerLink({
  href,
  label,
  children,
}: {
  href: string | null;
  label: string;
  children: React.ReactNode;
}) {
  if (!href) {
    return (
      <Button variant="ghost" size="icon" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button variant="ghost" size="icon" asChild>
      <ViewLink href={href} scroll={false} aria-label={label} icon>
        {children}
      </ViewLink>
    </Button>
  );
}

/**
 * The month's money at a glance (v3.6; the locked Reports design, 3 Dec 2026): the ring is the
 * share achieved ("54% achieved"), the four figures beside it (Achieved, Remaining, On hold,
 * Closed, not achieved) are the bar's parts and its key, and they add up to Potential, said under
 * the bar with the lines not priced yet. Owner only, like the page.
 */
function MoneyGlanceBand({ totals, notPricedLines }: { totals: Totals; notPricedLines: number }) {
  const glance = moneyGlance(totals);
  const parts = moneyParts(totals);
  const figures = [
    ["achieved", parts.achieved, "revenue-achieved"],
    ["remaining", parts.open, "revenue-remaining"],
    ["onHold", parts.onHold, "revenue-on-hold"],
    ["notAchieved", parts.closedNotAchieved, "revenue-closed"],
  ] as const;
  return (
    <div className={REVENUE_GLANCE} data-slot="revenue-glance">
      <div className={REVENUE_GLANCE_BAND}>
        <GlanceRing
          value={glance.percent}
          slot="revenue-ring"
          label={`${formatRupees(totals.achieved)} achieved of ${formatRupees(totals.potential)} (${glance.percent}%)`}
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {glance.percent}%
          </span>
          <span className="text-muted-foreground text-xs leading-none">achieved</span>
        </GlanceRing>
        <dl className={REVENUE_GLANCE_FIGURES} data-slot="revenue-figures">
          {figures.map(([part, value, slot]) => (
            <div
              key={slot}
              className="flex min-w-0 flex-wrap items-baseline gap-x-2"
              data-slot={slot}
            >
              <span
                aria-hidden
                className={cn("size-2.5 shrink-0 self-center rounded-sm", MONEY_FILLS[part])}
              />
              <dd className="font-semibold break-words tabular-nums">{formatRupees(value)}</dd>
              <dt className="text-muted-foreground text-sm">{MONEY_NAMES[part]}</dt>
            </div>
          ))}
        </dl>
      </div>
      {glance.parts.length > 0 ? (
        <GlanceBar
          slot="revenue-bar"
          className="h-3"
          label={glance.parts
            .map((part) => `${MONEY_NAMES[part.part]} ${Math.round(part.share)}%`)
            .join(", ")}
          parts={glance.parts.map((part) => ({ ...part, fill: MONEY_FILLS[part.part] }))}
        />
      ) : (
        <div aria-hidden className="bg-neutral-soft h-3 w-full rounded-full" />
      )}
      <p className="text-muted-foreground text-sm tabular-nums" data-slot="revenue-potential">
        Potential {formatRupees(totals.potential)}
        {notPricedLines > 0
          ? ` · ${notPricedLines} ${notPricedLines === 1 ? "line" : "lines"} not priced yet`
          : null}
      </p>
    </div>
  );
}

/** What the Owner should look at first: each row names its client and project and opens it. */
function NeedsALook({ exceptions }: { exceptions: RevenueException[] }) {
  return (
    <section aria-labelledby="revenue-needs-a-look" className={REVENUE_SECTION}>
      <h2 id="revenue-needs-a-look" className="text-sm font-medium">
        Needs a look
      </h2>
      <ul className={REVENUE_CARD} data-slot="revenue-exceptions">
        {exceptions.map((exception) => (
          <li key={exception.key}>
            <DrillLink
              href={exception.href}
              data-slot="revenue-exception"
              data-kind={exception.kind}
              className={cn(REVENUE_LINE, ROW_FOCUS)}
            >
              <span className={REVENUE_LINE_TEXT}>
                <span className="font-medium break-words">{exception.text}</span>
                <span className="text-muted-foreground text-xs break-words">{exception.where}</span>
              </span>
              <ChevronRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
            </DrillLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClientCard({
  client,
  scale,
  atClose,
}: {
  client: ClientGroup;
  /** By client's one scale (`clientScale`): every client's bar is drawn against it. */
  scale: number;
  /** A closed month's billing status at close, per line, where it differs from now (v3.5 Q13). */
  atClose: ReadonlyMap<string, string> | null;
}) {
  const { totals } = client;
  const notes = clientNotes(client);
  return (
    <div className={REVENUE_CARD} data-slot="revenue-client">
      <div className={REVENUE_CLIENT_HEAD}>
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="min-w-0 font-medium break-words">{client.clientName}</h3>
          <p className="tabular-nums" data-slot="revenue-client-figure">
            <span className="font-medium">{formatRupees(totals.achieved)}</span>{" "}
            <span className="text-muted-foreground text-xs">
              of {formatRupees(totals.potential)}
            </span>
          </p>
        </div>
        {/* v3.12 (locked design): the achieved bar with a mark at potential, one scale for all. */}
        <AchievedBar
          slot="revenue-client-bar"
          fill={barShare(totals.achieved, scale)}
          mark={barShare(totals.potential, scale)}
          label={`${client.clientName}: ${formatRupees(totals.achieved)} achieved of ${formatRupees(totals.potential)}`}
        />
        <p className="text-muted-foreground text-xs break-words tabular-nums">
          {/* Remaining is only the work still open (owner, 3 Dec 2026); On hold is its own figure. */}
          Remaining {formatRupees(remainingOpen(totals))}
          {notes.length > 0 ? (
            <span data-slot="revenue-client-notes"> · {notes.join(" · ")}</span>
          ) : null}
        </p>
      </div>
      <ul className="divide-border divide-y">
        {client.lines.map((line) => (
          <li key={lineKey(line)}>
            <Line line={line} atClose={atClose?.get(lineKey(line)) ?? null} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A thin bar: achieved filled (success), an optional mark where potential sits. */
function AchievedBar({
  fill,
  mark,
  label,
  slot,
}: {
  fill: number;
  mark?: number;
  label: string;
  slot: string;
}) {
  return (
    <span role="img" aria-label={label} data-slot={slot} className={REVENUE_BAR}>
      <span
        className="bg-success absolute inset-y-0 left-0 rounded-full"
        style={{ width: `${fill}%` }}
      />
      {mark !== undefined && mark > 0 ? (
        <span
          aria-hidden
          className="bg-foreground absolute -inset-y-0.5 w-0.5 rounded-full"
          style={{ left: `calc(${mark}% - 1px)` }}
        />
      ) : null}
    </span>
  );
}

/**
 * By category (v3.12; the locked Reports design, page 11): each category's achieved of potential,
 * inside the summary card, from every line of the month. A row sets the filter (a view control:
 * it replaces the entry); the current filter's row is marked.
 */
function CategoryRows({
  rows,
  current,
  href,
}: {
  rows: CategoryRow[];
  current: CategoryFilter;
  href: (category: CategoryFilter) => string;
}) {
  return (
    <ul data-slot="revenue-categories" aria-label="By category" className="divide-border divide-y">
      {rows.map((row) => (
        <li key={row.category}>
          <ViewLink
            href={href(row.category)}
            scroll={false}
            aria-current={row.category === current ? "true" : undefined}
            data-slot="revenue-category"
            data-category={row.category}
            className={cn(REVENUE_CATEGORY_ROW, ROW_FOCUS)}
          >
            <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
              <span className={cn("min-w-0", row.category === current && "font-medium")}>
                {CATEGORY_FILTER_LABELS[row.category]}
              </span>
              <span className="tabular-nums">
                <span className="font-medium" data-slot="revenue-category-achieved">
                  {formatRupees(row.achieved)}
                </span>{" "}
                <span className="text-muted-foreground text-xs">
                  of {formatRupees(row.potential)}
                </span>
              </span>
            </span>
            <AchievedBar
              slot="revenue-category-bar"
              fill={barShare(row.achieved, row.potential)}
              label={`${CATEGORY_FILTER_LABELS[row.category]}: ${formatRupees(row.achieved)} achieved of ${formatRupees(row.potential)}`}
            />
          </ViewLink>
        </li>
      ))}
    </ul>
  );
}

/** A retainer's cycle or a one-time project: it opens the project at its Billing section. */
function Line({ line, atClose }: { line: RevenueLine; atClose: string | null }) {
  const notes = lineNotes(line);
  return (
    <DrillLink
      href={lineHref(line)}
      data-slot="revenue-line"
      data-kind={line.kind}
      className={cn(REVENUE_LINE, ROW_FOCUS)}
    >
      <span className={REVENUE_LINE_TEXT}>
        <span className="font-medium break-words">
          {line.projectName}
          {line.held ? <OnHoldBadge className="ml-1.5 align-middle" /> : null}
        </span>
        <span className="text-muted-foreground text-xs break-words" data-slot="revenue-line-status">
          {lineStatus(line)}
        </span>
        {/* v2.5: Billed / Not billed (now), and the Owner's adjustment, on every line; a closed
            month adds the status at close only where it differs (v3.5 Q13). */}
        <span className="text-xs break-words" data-slot="revenue-line-billing">
          <span className={line.billed ? "text-muted-foreground" : undefined}>
            {lineBilling(line)}
          </span>
          {atClose ? (
            <span className="text-muted-foreground" data-slot="revenue-line-billing-at-close">
              {" "}
              · {atClose}
            </span>
          ) : null}
          {line.adjusted ? (
            <span className="text-muted-foreground" data-slot="revenue-line-adjusted">
              {" "}
              · Adjusted
            </span>
          ) : null}
        </span>
        {notes.length > 0 ? (
          <span className="text-xs break-words tabular-nums" data-slot="revenue-line-notes">
            {notes.join(" · ")}
          </span>
        ) : null}
      </span>
      <span className={REVENUE_LINE_FIGURE}>
        <span
          data-slot="revenue-line-figure"
          className={cn(
            "tabular-nums",
            line.amount === null && line.potential === 0 ? "text-muted-foreground" : "font-medium",
          )}
        >
          {lineFigure(line)}
        </span>
        {line.achieved > 0 ? (
          <span
            className="text-muted-foreground text-xs tabular-nums"
            data-slot="revenue-line-achieved"
          >
            {formatRupees(line.achieved)} achieved
          </span>
        ) : null}
      </span>
    </DrillLink>
  );
}
