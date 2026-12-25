import { ChevronRightIcon, GaugeIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ghostText } from "@/core/lib/ghost-text";
import { cn } from "@/core/lib/utils";
import type { ISODate } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { Skeleton } from "@/core/ui/primitives/skeleton";

import {
  type AppSpeed,
  beforeWords,
  daysLabel,
  firstDayWords,
  isSlow,
  lineNote,
  msWords,
  sinceWords,
  SPEED_DAYS,
  SPEED_DEVICES,
  SPEED_LIMIT_MS,
  speedAnswer,
  speedAnswerSub,
  speedChange,
  type SpeedGroup,
  speedRange,
  speedScale,
  type SpeedScreen,
  speedShare,
} from "../domain/app-speed";
import { AppSpeedRow } from "./app-speed-row";

/**
 * App speed (Reports → More reports; owner 23 Dec 2026, "the answer first"): the answer, then every
 * screen, slowest first, each opening a panel with its release, the one before and its last 14 days; phones
 * and laptops each a list of their own (owner 24 Dec 2026).
 * The Owner's only. Never how often a screen was opened, and nothing about whose phone it was.
 */

const LIST =
  "border-border bg-card shadow-raised divide-border min-w-0 divide-y overflow-hidden rounded-xl border";
/** A phone: the name and the times over the bar. A laptop: name, bar, change, time, in one line. */
const ROW =
  "grid min-h-14 grid-cols-[minmax(0,1fr)_1rem] items-center gap-x-3 gap-y-1.5 px-4 py-2 text-sm sm:px-5 md:min-h-12 md:grid-cols-[11rem_minmax(0,1fr)_7rem_4.5rem_1rem]";
/** The name and the times: side by side, one under the other where they do not fit (large text). */
const NAME_AND_TIMES = "flex min-w-0 flex-wrap justify-between gap-x-3 md:contents";
const BAR_CELL = "col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1";
const FOOTNOTE = `Bar = typical · mark = ${SPEED_LIMIT_MS} ms, the limit`;

const HEADINGS = { phones: "Phones", laptops: "Laptops" } as const;
/** One kind of device: its heading and its list. */
const GROUP = "flex flex-col gap-2";

const linesOf = ({ all, screens }: SpeedGroup): readonly SpeedScreen[] =>
  all ? [all, ...screens] : screens;

/** Nothing has been opened often enough, on this kind of device or on both. */
function NoTimings({ on }: { on: string }) {
  return (
    <EmptyState
      icon={GaugeIcon}
      title="No timings yet"
      description={`The team’s ${on} send their times as MaxOff is put away. A screen shows here once it has been opened 20 times in the last 7 days.`}
    />
  );
}

export function AppSpeedReport({ speed, today }: { speed: AppSpeed; today: ISODate }) {
  const every = SPEED_DEVICES.flatMap((device) => linesOf(speed[device]));
  if (every.length === 0) return <NoTimings on="phones and laptops" />;
  const scale = speedScale(every);
  const mixed = every.some(({ since }) => since !== null);
  return (
    <div className="flex flex-col gap-5" data-slot="app-speed">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold text-balance" data-slot="speed-answer">
          {speedAnswer(speed)}
        </h2>
        <p className="text-muted-foreground text-sm">{speedAnswerSub(speed)}</p>
      </div>
      {SPEED_DEVICES.map((device) => (
        <section key={device} aria-label={HEADINGS[device]} className={GROUP}>
          <h3 className="text-sm font-semibold">{HEADINGS[device]}</h3>
          {linesOf(speed[device]).length === 0 ? (
            <NoTimings on={device} />
          ) : (
            <ul className={LIST} data-slot="speed-screens">
              {linesOf(speed[device]).map((screen) => (
                <li key={screen.key}>
                  <AppSpeedRow
                    id={`${device}:${screen.key}`}
                    name={`${screen.name}, ${device}`}
                    className={ROW}
                    row={<Row screen={screen} scale={scale} mixed={mixed} />}
                  >
                    <Panel screen={screen} today={today} />
                  </AppSpeedRow>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-muted-foreground -mt-2 text-xs">{FOOTNOTE}</p>
    </div>
  );
}

function Row({ screen, scale, mixed }: { screen: SpeedScreen; scale: number; mixed: boolean }) {
  const slow = isSlow(screen.ms);
  const note = lineNote(screen, mixed);
  return (
    <>
      <span className={NAME_AND_TIMES}>
        <span className="min-w-0 font-medium">{screen.name}</span>
        <span className="text-muted-foreground hidden text-right md:block">{note}</span>
        <span className="ml-auto text-right">
          {note ? <span className="text-muted-foreground mr-3 md:hidden">{note} </span> : null}
          <Time ms={screen.ms} />
        </span>
      </span>
      <span className={BAR_CELL}>
        <SpeedBar ms={screen.ms} slow={slow} scale={scale} />
      </span>
      <ChevronRightIcon className="text-muted-foreground size-4" aria-hidden />
    </>
  );
}

/** A time, red and in words over the limit. */
function Time({ ms }: { ms: number }) {
  if (!isSlow(ms)) return <span className="tabular-nums">{msWords(ms)}</span>;
  return (
    <span className="text-danger font-semibold tabular-nums">
      {msWords(ms)}
      <span className="sr-only">, over the limit</span>
    </span>
  );
}

function SpeedBar({ ms, slow, scale }: { ms: number; slow: boolean; scale: number }) {
  return (
    <span aria-hidden className="bg-neutral-soft relative block h-1.5 rounded-full">
      <span
        className={cn(
          "absolute inset-y-0 left-0 rounded-full",
          slow ? "bg-danger" : "bg-neutral/45",
        )}
        style={{ width: `${speedShare(ms, scale)}%` }}
      />
      <span
        className="bg-foreground/70 absolute -top-1 h-3.5 w-0.5 rounded-full"
        style={{ left: `${speedShare(SPEED_LIMIT_MS, scale)}%` }}
      />
    </span>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="ml-auto text-right">{children}</dd>
    </div>
  );
}

function Panel({ screen, today }: { screen: SpeedScreen; today: ISODate }) {
  const change = speedChange(screen);
  return (
    <div className="flex flex-col gap-5" data-slot="speed-panel">
      <dl className="flex flex-col gap-3">
        <Fact label={sinceWords(screen.since, today)}>
          <Time ms={screen.ms} />
        </Fact>
        {screen.since === null ? null : (
          <Fact label={beforeWords(screen.since, today)}>
            {screen.before === null ? (
              <span className="text-muted-foreground">nothing to compare with yet</span>
            ) : (
              <>
                {msWords(screen.before)}
                <span className="text-muted-foreground"> · now {change}</span>
              </>
            )}
          </Fact>
        )}
        <Fact label="Limit">{msWords(SPEED_LIMIT_MS)}</Fact>
      </dl>
      <section aria-label={`The last ${SPEED_DAYS} days`}>
        <h3 className="text-muted-foreground mb-3">The last {SPEED_DAYS} days</h3>
        <Days days={screen.days} today={today} />
      </section>
    </div>
  );
}

/** One bar a day, the limit a dashed line across; a day with too few openings keeps its place, empty. */
function Days({ days, today }: { days: SpeedScreen["days"]; today: ISODate }) {
  const range = speedRange(days, today);
  if (range === null) return <p>No day has enough openings to say.</p>;
  const most = Math.max(SPEED_LIMIT_MS, ...days.map((ms) => ms ?? 0));
  return (
    <>
      <div
        role="img"
        aria-label={daysLabel(days, today)}
        className="relative flex h-28 items-end gap-1"
      >
        {days.map((ms, index) => (
          <span
            key={index}
            data-slot="speed-day"
            className={cn(
              "min-w-0 flex-1 rounded-t",
              ms !== null && (isSlow(ms) ? "bg-danger" : "bg-neutral/45"),
            )}
            style={{ height: `${((ms ?? 0) / most) * 100}%` }}
          />
        ))}
        <span
          className="border-foreground/50 absolute inset-x-0 border-t border-dashed"
          style={{ bottom: `${(SPEED_LIMIT_MS / most) * 100}%` }}
        />
      </div>
      <div aria-hidden className="text-muted-foreground mt-2 flex justify-between text-xs">
        <span>{firstDayWords(today)}</span>
        <span>Today</span>
      </div>
      <p aria-hidden className="text-muted-foreground mt-2 text-xs">
        {range}
      </p>
    </>
  );
}

const GHOST =
  "bg-muted rounded-md box-decoration-clone text-transparent select-none motion-safe:animate-pulse";
/** Rows drawn while it reads: every screen together and the ones opened often. */
const GHOST_ROWS = { phones: 9, laptops: 8 } as const;

/** The page while it reads, traced: the answer, its line and the rows. */
export function AppSpeedSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading app speed"
      className="flex flex-col gap-5"
      data-slot="loading-app-speed"
    >
      <div aria-hidden className="flex flex-col gap-1">
        <p className="text-xl font-semibold">
          <span className={GHOST}>{ghostText("Calendar is slow on phones")}</span>
        </p>
        <p className="text-sm">
          <span className={GHOST}>
            {ghostText(
              "The other 11 open in under 300 ms. On the team’s phones and laptops, in the last 7 days.",
            )}
          </span>
        </p>
      </div>
      {SPEED_DEVICES.map((device) => (
        <div key={device} aria-hidden className={GROUP}>
          <p className="text-sm font-semibold">{HEADINGS[device]}</p>
          <ul className={LIST}>
            {Array.from({ length: GHOST_ROWS[device] }, (_, index) => (
              <li key={index}>
                <div className={ROW}>
                  <span className={NAME_AND_TIMES}>
                    <span className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-20" />
                    </span>
                    <span className="hidden justify-end md:flex">
                      <Skeleton className="h-3.5 w-20" />
                    </span>
                    <span className="ml-auto flex h-5 items-center justify-end gap-3">
                      <Skeleton className="h-3.5 w-20 md:hidden" />
                      <Skeleton className="h-3.5 w-12" />
                    </span>
                  </span>
                  <span className={BAR_CELL}>
                    <Skeleton className="h-1.5 w-full rounded-full" />
                  </span>
                  <ChevronRightIcon className="text-muted-foreground size-4" />
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p aria-hidden className="text-muted-foreground -mt-2 text-xs">
        {FOOTNOTE}
      </p>
    </div>
  );
}
