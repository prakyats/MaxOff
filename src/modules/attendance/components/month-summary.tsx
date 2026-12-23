import { ArrowRightIcon, ChevronRightIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ROLE_LABELS } from "@/core/lib/role-labels";
import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import { DrillLink } from "@/core/ui/composites/drill-link";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { GlanceBar, GlanceRing, RING_SIZE } from "@/core/ui/composites/glance";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import { DayStripSkeleton } from "@/core/ui/composites/day-strip";
import { APPROVALS_IN_FULL } from "@/core/ui/navigation/deep-link";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import {
  dayFigure,
  type MonthSummary,
  type MonthCalendar,
  monthAlso,
  sumMonth,
  teamFacts,
  teamMonthWords,
  teamSoFar,
  undecidedAtCloseWords,
  waitingWords,
} from "../domain/summary";

/** The By person grid (locked Reports design, owner declutter 3 Dec 2026): person 150 px, strip, Worked 80, Also up to 200, To pay 80, the chevron. */
const PERSON_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 xl:grid-cols-[minmax(0,150px)_minmax(308px,1fr)_80px_minmax(0,200px)_80px_16px] xl:gap-4";
/** v3.15 M1 (owner, 10 Dec 2026): without "Also" when no row has anything for it. */
const PERSON_GRID_NO_ALSO =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 xl:grid-cols-[minmax(0,150px)_minmax(308px,1fr)_80px_80px_16px] xl:gap-4";
const PERSON_ROW = "min-h-14 px-4 py-3 xl:px-5 xl:py-2.5";
const PERSON_CARD = "border-border bg-card shadow-raised overflow-hidden rounded-lg border";

function AlsoWords({ also }: { also: ReturnType<typeof monthAlso> }) {
  return also.map((item, index) => (
    <span key={item.key}>
      {index > 0 ? <span className="text-muted-foreground"> · </span> : null}
      <span
        data-also={item.key}
        className={cn(item.tone === "attention" ? "text-attention" : "text-muted-foreground")}
      >
        {item.words}
      </span>
    </span>
  ));
}

/** The laptop header over the rows: Person · the days · Worked · Also · To pay. */
function PersonHead({ days, also }: { days: ReactNode; also: boolean }) {
  return (
    <div
      aria-hidden
      data-slot="team-month-head"
      className={cn(
        also ? PERSON_GRID : PERSON_GRID_NO_ALSO,
        "text-muted-foreground border-border hidden border-b px-5 py-2 text-xs xl:grid",
      )}
    >
      <span>Person</span>
      <span>{days}</span>
      <span className="text-right">Worked</span>
      {also ? <span>Also</span> : null}
      <span className="text-right">To pay</span>
      <span />
    </div>
  );
}

/** "By person" and its note over the card. */
function PersonHeading() {
  return (
    <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
      By person
      <span className="text-muted-foreground text-xs font-normal">
        one cell a day · opens the person&apos;s month
      </span>
    </h2>
  );
}

/**
 * The team's month for the Owner, person by person (More → Reports → Month; kickoff 3b decision
 * 30; the locked Reports design with the owner's declutter, 3 Dec 2026): a row is the person, their
 * day strip, days worked of the working days so far, "Also" (only what the strip cannot show) and
 * the approved expenses still to pay (`toPay`, handed in by the page from `modules/expenses`). The
 * strip shows leave, absence, late starts, half days and waiting days day by day, so they have no
 * column; the exact counts are one tap deeper, on the person's month. A row opens it.
 */
export function TeamMonthList({
  summaries,
  month,
  days,
  soFar,
  toPay,
  strips,
  avatars,
  legend,
}: {
  summaries: MonthSummary[];
  month: string;
  /** The laptop header's days: "1–18 Dec · 16 working days". */
  days: string;
  /** Each person's working days so far by member id (the strips' tally); the month's otherwise. */
  soFar?: ReadonlyMap<string, number>;
  /** "₹3,200" by member id: approved and not paid yet. */
  toPay?: Readonly<Record<string, string>>;
  /** Each person's day strip by member id, drawn by the page (`DayStrip`). */
  strips?: Readonly<Record<string, ReactNode>>;
  /** Each person's photo by member id (`members.avatar_file_id`); initials where none. */
  avatars?: Readonly<Record<string, string | null>>;
  /** The strips' key, under the rows inside the card. */
  legend?: ReactNode;
}) {
  if (summaries.length === 0) {
    return (
      <EmptyState
        icon={ClockIcon}
        title="Nobody to show for this month"
        description={`Admins and ${ROLE_LABELS.staff} who had joined by then appear here.`}
      />
    );
  }
  const anyAlso = summaries.some((summary) => monthAlso(summary).length > 0);
  return (
    <section aria-label="By person" className="flex flex-col gap-2" data-slot="team-month-people">
      <PersonHeading />
      <div className={PERSON_CARD}>
        <PersonHead days={days} also={anyAlso} />
        <ul data-slot="team-month" className="divide-border divide-y">
          {summaries.map((summary) => {
            const of = soFar?.get(summary.memberId) ?? summary.workingDays;
            const worked = (
              <>
                <span className="text-foreground text-sm font-semibold">
                  {dayFigure(summary.daysWorked)}
                </span>{" "}
                <span className="text-muted-foreground">of {of}</span>
              </>
            );
            const also = monthAlso(summary);
            const pay = toPay?.[summary.memberId];
            return (
              <li key={summary.memberId} data-slot="team-month-row">
                <DrillLink
                  href={`/people/${summary.memberId}/month?month=${month}`}
                  className={cn(
                    anyAlso ? PERSON_GRID : PERSON_GRID_NO_ALSO,
                    PERSON_ROW,
                    "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5 font-medium">
                    <PersonAvatar
                      size={28}
                      person={{
                        id: summary.memberId,
                        name: summary.fullName,
                        avatarFileId: avatars?.[summary.memberId] ?? null,
                      }}
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{summary.fullName}</span>
                      <span className="text-muted-foreground hidden truncate text-xs font-normal xl:block">
                        {ROLE_LABELS[summary.role]}
                      </span>
                    </span>
                  </span>
                  <span
                    className="text-right text-xs whitespace-nowrap tabular-nums xl:hidden"
                    data-slot="team-month-worked"
                  >
                    {worked}
                  </span>
                  <span className="col-span-full xl:col-span-1" data-slot="team-month-strip">
                    {strips?.[summary.memberId] ?? null}
                  </span>
                  <span
                    className="hidden text-right text-sm whitespace-nowrap tabular-nums xl:block"
                    data-slot="team-month-worked"
                  >
                    {worked}
                  </span>
                  {anyAlso ? (
                    <span className="hidden min-w-0 text-xs xl:block" data-slot="team-month-also">
                      <AlsoWords also={also} />
                    </span>
                  ) : null}
                  <span
                    // Longer than its column (paise near ₹1 crore): it grows to the left, so every
                    // amount in the column still ends on the same edge.
                    className={cn(
                      "hidden justify-self-end text-right text-sm whitespace-nowrap tabular-nums xl:block",
                      !pay && "text-muted-foreground",
                    )}
                    data-slot="team-month-unpaid"
                  >
                    {pay ?? "—"}
                  </span>
                  {also.length > 0 || pay ? (
                    <span
                      className="col-span-full flex flex-wrap gap-x-3 gap-y-1 text-xs xl:hidden"
                      data-slot="team-month-meta"
                    >
                      {also.length > 0 ? (
                        <span>
                          <AlsoWords also={also} />
                        </span>
                      ) : null}
                      {pay ? (
                        <span className="text-muted-foreground">
                          <b className="text-foreground font-semibold">{pay}</b> to pay
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <ChevronRightIcon
                    className="text-muted-foreground hidden size-4 shrink-0 xl:block"
                    aria-hidden
                  />
                </DrillLink>
              </li>
            );
          })}
        </ul>
        {legend ? (
          <div className="border-border border-t px-4 pt-1 pb-4 xl:px-5">{legend}</div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The By person card while it reads (the Month report's loading screen): the heading, the laptop
 * header with its words, and five rows traced as `TeamMonthList` draws them: avatar and name with
 * the worked figure on a phone, the strip, then the laptop columns. The legend is words only.
 */
export function TeamMonthListSkeleton({ legend }: { legend: ReactNode }) {
  return (
    <div aria-hidden className="flex flex-col gap-2" data-slot="loading-team-month">
      <PersonHeading />
      <div className={PERSON_CARD}>
        <PersonHead
          also
          days={
            <span className="flex h-4 items-center">
              <Skeleton className="h-3 w-36" />
            </span>
          }
        />
        <ul className="divide-border divide-y" data-slot="loading-team-month-rows">
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={cn(PERSON_GRID, PERSON_ROW)}>
              <span className="flex min-w-0 items-center gap-2.5">
                <Skeleton className="size-7 shrink-0 rounded-full" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex h-6 items-center">
                    <Skeleton className="h-4 w-24 max-w-full" />
                  </span>
                  <span className="hidden h-4 items-center xl:flex">
                    <Skeleton className="h-3 w-12" />
                  </span>
                </span>
              </span>
              <span className="flex h-5 items-center xl:hidden">
                <Skeleton className="h-3.5 w-12" />
              </span>
              <span className="col-span-full xl:col-span-1" data-slot="loading-team-month-strip">
                <DayStripSkeleton />
              </span>
              <span className="hidden h-5 items-center justify-end xl:flex">
                <Skeleton className="h-3.5 w-12" />
              </span>
              <span className="hidden xl:block" />
              <span className="hidden h-5 items-center justify-end xl:flex">
                <Skeleton className="h-3.5 w-12" />
              </span>
              <Skeleton className="hidden size-4 xl:block" />
            </li>
          ))}
        </ul>
        <div className="border-border border-t px-4 pt-1 pb-4 xl:px-5">{legend}</div>
      </div>
    </div>
  );
}

/** The team bar's parts (locked Reports design): worked green, leave grey, absent red, not decided amber. */
const TEAM_FILLS = {
  worked: "bg-success",
  leave: "bg-neutral/40",
  absent: "bg-danger",
  waiting: "bg-attention",
} as const;
const TEAM_DAYS = {
  worked: "daysWorked",
  leave: "leaveDays",
  absent: "absentDays",
  waiting: "pendingDays",
} as const;
const TEAM_NAMES = {
  worked: "Worked",
  leave: "Leave",
  absent: "Absent",
  waiting: "Not decided",
} as const;

/** The card's frame, shared with its skeleton. */
const TEAM_CARD =
  "border-border bg-card shadow-raised flex flex-col gap-3 rounded-xl border px-4 py-4 sm:px-5";

function TeamCardHead({ title, sub }: { title: ReactNode; sub: ReactNode }) {
  return (
    <header className="flex flex-col gap-0.5">
      <h2 className="text-base leading-tight font-semibold">Team · {title}</h2>
      <div className="text-muted-foreground text-sm">{sub}</div>
    </header>
  );
}

/**
 * The team's month at a glance (v3.6; the locked Reports design, 3 Dec 2026): "Team · December so
 * far", the month's working days gone and how many people, the ring of days worked of the working
 * days so far (every person's, from the day strips), Leave, Absent, Not decided and Half days
 * beside it, and the bar of those parts. From `month_summary()` and the strips' tally.
 */
export function TeamMonthGlance({
  summaries,
  title,
  days,
  saved = false,
}: {
  summaries: MonthSummary[];
  /** "December so far" (this month) or "November". */
  title: string;
  /** The month's calendar (`stripTally`) and every person's working days so far, summed. */
  days: MonthCalendar & { soFarTotal: number };
  /**
   * A closed month's saved figures (owner 22 Dec 2026): days still undecided at the close are a
   * fact of that report, so they are words, not the way to Approvals.
   */
  saved?: boolean;
}) {
  const team = sumMonth(summaries);
  const glance = teamSoFar(team, days.soFarTotal);
  const sub = teamMonthWords(days, summaries.length);
  const facts = teamFacts(summaries);
  const waitingNames = facts.waitingPeople
    .map((p) => `${p.fullName} ${dayFigure(p.days)}`)
    .join(" · ");
  const counts = [
    { part: "leave", label: "Leave", value: team.leaveDays, fill: TEAM_FILLS.leave, tone: "" },
    {
      part: "absent",
      label: "Absent",
      value: team.absentDays,
      fill: TEAM_FILLS.absent,
      tone: "text-danger",
    },
    {
      part: "waiting",
      label: "Not decided",
      value: team.pendingDays,
      fill: TEAM_FILLS.waiting,
      tone: "text-attention",
    },
    // A plain figure, no swatch (corrected 3 Dec): a half day is not a part of the bar.
    { part: "half", label: "Half days", value: team.halfDays, fill: null, tone: "" },
  ] as const;
  return (
    <section aria-label="The team's month" data-slot="team-month-glance" className={TEAM_CARD}>
      <TeamCardHead title={title} sub={sub} />
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <GlanceRing
          value={glance.percent}
          slot="month-ring"
          label={`${dayFigure(team.daysWorked)} of ${days.soFarTotal} days worked`}
        >
          <span className="text-xl leading-none font-semibold tabular-nums sm:text-2xl">
            {dayFigure(team.daysWorked)}
          </span>
          <span className="text-muted-foreground text-xs leading-none tabular-nums">
            of {days.soFarTotal}
          </span>
        </GlanceRing>
        <dl
          className="grid min-w-0 flex-1 basis-48 grid-cols-2 items-start gap-x-3 gap-y-1.5 text-sm"
          data-slot="team-month-counts"
        >
          {counts.map((count) => (
            <div
              key={count.part}
              className="flex min-w-0 flex-wrap items-baseline gap-x-2"
              data-part={count.part}
            >
              <span
                aria-hidden
                className={cn(
                  "size-2.5 shrink-0 self-center rounded-sm",
                  count.fill ?? "bg-transparent",
                )}
              />
              <dd
                className={cn("text-lg font-semibold tabular-nums", count.value > 0 && count.tone)}
              >
                {dayFigure(count.value)}
              </dd>
              <dt className="text-muted-foreground">{count.label}</dt>
            </div>
          ))}
        </dl>
      </div>
      <GlanceBar
        slot="month-bar"
        className="h-3"
        label={glance.parts
          .map(
            (part, index) =>
              `${index === 0 ? TEAM_NAMES[part.part] : TEAM_NAMES[part.part].toLowerCase()} ${dayFigure(team[TEAM_DAYS[part.part]])}`,
          )
          .join(", ")}
        parts={glance.parts.map((part) => ({ ...part, fill: TEAM_FILLS[part.part] }))}
      />
      {/* v3.12 (locked design): what the strips cannot show, as four boxes, then what waits. */}
      <div className={TEAM_FACTS} data-slot="team-month-facts">
        <FactBox
          slot="team-month-late"
          value={facts.lateStarts}
          label={
            facts.latePeople > 0
              ? `Late starts · ${facts.latePeople} ${facts.latePeople === 1 ? "person" : "people"}`
              : "Late starts"
          }
        />
        <FactBox
          slot="team-month-unanswered"
          value={facts.leftUnanswered}
          label="Left early, not answered"
        />
        <FactBox slot="team-month-overtime" value={facts.overtimeNotes} label="Overtime notes" />
        <FactBox
          slot="team-month-comp"
          value={dayFigure(facts.compEarned)}
          label={`Comp leave earned · ${dayFigure(facts.compUsed)} used`}
        />
      </div>
      <div className="-mb-2 flex flex-col">
        {/* The drawn footer: the words, then who (muted), then Approvals. One line that cuts
            short on a narrow screen (its full words are the link's name), so the card keeps its
            height and nothing reaches past the edge at large text. */}
        {/* The drawn footer (`foot`): the words on the left, who and "Approvals" on the right
            beside the arrow, at every width (the drawing's phone frame too). The words wrap to two
            lines at most and the row keeps two lines' height, so it never depends on the data; the
            names are cut short first, and at very large text the right side takes its own line. */}
        {saved && facts.waiting > 0 ? (
          <div className={WAITING_ROW} data-slot="team-month-waiting">
            <span className={WAITING_LINE}>
              <span
                className={cn(WAITING_WORDS, "font-medium")}
                data-slot="team-month-waiting-words"
              >
                {undecidedAtCloseWords(facts.waiting)}
              </span>
              {/* Under the words on a narrow screen, so it starts where they do. */}
              <span className={cn(WAITING_PAGE, "ml-0")} data-slot="team-month-waiting-page">
                <span className="min-w-16 truncate">{waitingNames}</span>
              </span>
            </span>
          </div>
        ) : (
          <DrillLink
            href={APPROVALS_IN_FULL}
            data-slot="team-month-waiting"
            aria-label={[waitingWords(facts.waiting), waitingNames, "Approvals"]
              .filter(Boolean)
              .join(" · ")}
            className={cn(
              WAITING_ROW,
              "active:bg-muted/60 focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset",
            )}
          >
            <span className={WAITING_LINE}>
              <span
                className={cn(
                  WAITING_WORDS,
                  facts.waiting === 0 ? "text-muted-foreground" : "font-medium",
                )}
                data-slot="team-month-waiting-words"
              >
                {waitingWords(facts.waiting)}
              </span>
              <span className={WAITING_PAGE} data-slot="team-month-waiting-page">
                {waitingNames ? (
                  <span className="min-w-16 truncate">{waitingNames}&nbsp;·&nbsp;</span>
                ) : null}
                <span className="shrink-0">Approvals</span>
              </span>
            </span>
            <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          </DrillLink>
        )}
      </div>
    </section>
  );
}

/** One of the Team card's boxes: a figure over its words (the locked design's `.fb`). */
function FactBox({
  value,
  label,
  slot,
  tone,
}: {
  value: ReactNode;
  label: ReactNode;
  slot?: string;
  tone?: string | undefined;
}) {
  return (
    <div className={FACT_BOX} data-slot={slot}>
      <b
        className={cn(
          "text-foreground block text-base leading-tight font-semibold tabular-nums",
          tone,
        )}
      >
        {value}
      </b>
      {label}
    </div>
  );
}

const TEAM_FACTS = "grid grid-cols-2 gap-2";
/** The waiting row: the landing footer row's box (`LandingRow`), its words and page side by side. */
const WAITING_ROW =
  "border-border -mx-4 flex min-h-14 items-center gap-3 border-t px-4 py-2 text-sm sm:-mx-5 sm:px-5";
const WAITING_LINE = "flex min-w-0 flex-1 flex-wrap items-center gap-x-3";
const WAITING_WORDS = "line-clamp-2 min-w-24 flex-1";
const WAITING_PAGE =
  "text-muted-foreground ml-auto flex max-w-full min-w-0 items-center justify-end text-xs";
/** 68 px: the figure and two label lines, so a label that wraps (or its skeleton's unseen run) never changes the card's height. */
const FACT_BOX =
  "bg-muted/60 text-muted-foreground min-h-17 min-w-0 rounded-lg px-2.5 py-2 text-xs";

/** The team's month card while it reads: its header (the words drawn unseen), the ring and counts, the bar. */
export function TeamMonthGlanceSkeleton() {
  return (
    <div aria-hidden data-slot="team-month-glance-loading" className={TEAM_CARD}>
      <TeamCardHead
        // The month is not known here (a loading screen has no address): its words unseen, so a
        // past month never flashes "so far" (owner, 3 Dec 2026: any past month looks the same).
        title={
          <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
            {ghostText("December so far")}
          </span>
        }
        sub={
          // This month's line, its words unseen, so it wraps where the page's does.
          <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
            {ghostText(
              "Working day 16 of 27 · 15 gone, 12 left including today ·\u00a09\u00a0people",
            )}
          </span>
        }
      />
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Skeleton className={cn("shrink-0 rounded-full", RING_SIZE)} />
        <div className="grid min-w-0 flex-1 basis-48 grid-cols-2 gap-x-3 gap-y-1.5">
          {[0, 1, 2, 3].map((line) => (
            <span key={line} className="flex h-7 items-center">
              <Skeleton className="h-4 w-24 max-w-full" />
            </span>
          ))}
        </div>
      </div>
      <Skeleton className="h-3 w-full rounded-full" />
      <div className={TEAM_FACTS} data-slot="team-month-facts-loading">
        {/* The boxes' words drawn unseen, so they wrap as the real ones do at large text. */}
        {["9", "1", "6", "3"].map(ghostText).map((value, box) => (
          <div key={box} className={FACT_BOX}>
            <b className="block text-base leading-tight font-semibold">
              <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                {value}
              </span>
            </b>
            <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
              {ghostText(
                [
                  "Late starts · 4 people",
                  "Left early, not answered",
                  "Overtime notes",
                  "Comp leave earned · 0 used",
                ][box] ?? "",
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="-mb-2 flex flex-col">
        {/* The waiting row's own boxes, its words unseen (two lines' height, as the row). */}
        <div className={WAITING_ROW}>
          <span className={WAITING_LINE}>
            <span className={WAITING_WORDS}>
              <span className="bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse">
                {ghostText("2 days waiting")}
              </span>
            </span>
            <span className={WAITING_PAGE}>
              <span className="bg-muted rounded-md text-transparent select-none motion-safe:animate-pulse">
                {ghostText("Approvals")}
              </span>
            </span>
          </span>
          <ArrowRightIcon className="text-muted-foreground size-4 shrink-0" />
        </div>
      </div>
    </div>
  );
}
