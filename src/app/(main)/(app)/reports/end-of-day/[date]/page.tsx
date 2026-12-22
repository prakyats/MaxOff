import { CalendarOffIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { checkThenRead } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { formatIST, istDayStart, systemClock, todayIST } from "@/core/time";
import { EmptyState } from "@/core/ui/composites/empty-state";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  cutoffWords,
  eodDateHeading,
  eodDayState,
  EodReportView,
  getEodReport,
  liveNote,
  parseEodDate,
  previewEodReport,
  savedNote,
} from "@/modules/reports";
import { getSettings } from "@/modules/settings";

import { EOD_REPORT_DESCRIPTION } from "../copy";
import { EOD_NOTE_CLASS, EodDayArrows } from "../eod-day-arrows";

/** The tab names the day ("End of day · 21 Oct · MaxOff"); no read beyond the address. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ date: string }>;
}): Promise<Metadata> {
  const date = parseEodDate((await params).date);
  return { title: date ? `End of day · ${formatIST(istDayStart(date), "d MMM")}` : "End of day" };
}

/**
 * One day's end-of-day report (6.5; Kickoff 6 decisions 16–17; WORKFLOWS §8a), one tap under
 * Reports → End of day (a drill-down with the §14.2 k back control; the notification's deep link
 * lands here with the list beneath). Today is computed live, so far; yesterday live until the
 * End-day cutoff ("Live until it saves at 5:00 am"), then its saved row; any earlier day shows
 * the saved row only, never recomputed. `reports.all` (the Owner); a date that is not one is 404.
 */
export default async function EndOfDayReportPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const [, [{ date: segment }, settings]] = await checkThenRead(
    requirePermission("reports.all"),
    Promise.all([params, getSettings()]),
  );
  const date = parseEodDate(segment);
  if (!date) notFound();
  const today = todayIST();
  const state = eodDayState({
    date,
    today,
    cutoff: settings.endDayCutoffTime,
    now: systemClock(),
  });
  const live = state === "today" || state === "yesterday_live";
  const saved = state === "future" || live ? null : await getEodReport(date);
  const report = state === "future" ? null : live ? await previewEodReport(date) : saved?.report;
  const note = state === "future" ? null : liveNote(state, settings.endDayCutoffTime);
  // The title bar stays "End of day" (its loading screen cannot know the date); the day is the
  // first line under it, with its note, and the day arrows at the right (locked drawing).
  const header = (
    <>
      <PageHeader
        back={{ href: "/reports/end-of-day", label: "End of day" }}
        title="End of day"
        description={EOD_REPORT_DESCRIPTION}
        help={EOD_REPORT_DESCRIPTION}
      />
      {/* As drawn (owner, 10 Dec 2026): the day and its note on the left, ‹ › on the right. On a
          phone the note keeps two lines' room (a long live note wraps beside the arrows), so the
          page never moves past its skeleton. */}
      <div className="mb-4 flex min-h-11 items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* min-h, not h: at large text the date wraps, and pushes the note down (§14.2 i). */}
          <h2 data-slot="eod-date" className="flex min-h-5 items-center text-sm font-semibold">
            {eodDateHeading(date)}
          </h2>
          {note ? (
            <p data-slot="eod-live-note" className={EOD_NOTE_CLASS} title={note}>
              {note}
            </p>
          ) : saved ? (
            <p data-slot="eod-saved-note" className={EOD_NOTE_CLASS}>
              {savedNote(saved.generatedAt)}
            </p>
          ) : (
            <p className={EOD_NOTE_CLASS} />
          )}
        </div>
        <EodDayArrows date={date} today={today} />
      </div>
    </>
  );
  if (state === "future") {
    return (
      <>
        {header}
        <EmptyState
          icon={CalendarOffIcon}
          title="That day hasn't come yet"
          description="A report is built as the day goes and saved the next morning."
        />
      </>
    );
  }
  return (
    <>
      {header}
      {report ? (
        <EodReportView report={report} saved={!live} />
      ) : (
        <EmptyState
          icon={CalendarOffIcon}
          title="Not saved yet"
          description={`This day's report saves at ${cutoffWords(settings.endDayCutoffTime)} the morning after, and this one hasn't been saved. Reports began with the end-of-day job.`}
        />
      )}
    </>
  );
}
