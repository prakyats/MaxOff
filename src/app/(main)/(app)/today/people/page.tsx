import type { Metadata } from "next";

import { nameShortener } from "@/core/lib/short-name";
import { checkThenRead } from "@/core/lib/start-early";
import { requirePermission } from "@/core/permissions/server";
import { addISTDays, todayIST } from "@/core/time";
import { PageHeader } from "@/core/ui/composites/page-header";
import {
  getHoursToday,
  getTodayPeople,
  getUnendedYesterday,
  PeopleBoard,
  summariseToday,
} from "@/modules/attendance";
import { getSettings } from "@/modules/settings";

import { readDirectory } from "../../tasks/reads";

import { EVERYONE_HEADER } from "./header";

export const metadata: Metadata = { title: EVERYONE_HEADER.title };

/**
 * Everyone today (2.4; its own page since 6.2; the calm board, owner 23 Dec 2026), one tap in from the Owner's
 * Today, whose Attendance line opens it: everyone expected today, each once, by where they are
 * (`PeopleBoard`). No filters: an old address with `?group=` shows the whole page. A drill-down with the
 * §14.2 k back control. `attendance.view_all` (the Owner).
 *
 * "Didn't end yesterday" (kickoff 6 decision 24, amended by the owner 2026-10-08): the people whose End day
 * was not recorded yesterday and whose day the Owner has not decided, from the End-day cutoff on.
 */
export default async function TodayPeoplePage() {
  const [, [today, unended, hoursToday, settings, directory]] = await checkThenRead(
    requirePermission("attendance.view_all"),
    Promise.all([
      getTodayPeople(),
      getUnendedYesterday(),
      // v1.9 W4: Late, Stay until and early leave on each row, and Stay until behind the ⋯.
      getHoursToday(),
      getSettings(),
      // The photos and first names.
      readDirectory(),
    ]),
  );
  const short = nameShortener(
    directory.filter((member) => member.status === "active").map((member) => member.fullName),
  );
  return (
    <>
      <PageHeader {...EVERYONE_HEADER} />
      <PeopleBoard
        summary={summariseToday(today.people, today.isDayOff, unended)}
        yesterday={unended}
        yesterdayDate={addISTDays(todayIST(), -1)}
        hours={Object.fromEntries(hoursToday.map((row) => [row.memberId, row]))}
        workEnd={settings.workEndTime}
        names={Object.fromEntries(directory.map((member) => [member.id, short(member.fullName)]))}
        faces={Object.fromEntries(
          directory.map((member) => [
            member.id,
            { id: member.id, name: member.fullName, avatarFileId: member.avatarFileId },
          ]),
        )}
      />
    </>
  );
}
