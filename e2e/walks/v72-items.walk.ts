import { expect, test } from "@playwright/test";

import { formatIST, systemClock, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import { HOME, justLooking } from "./role";
import { crewMember, ownDay, ownHours, plansAhead, REASON, waitingLates } from "./v72-items";

/**
 * What the walk of v7.2 needs on staging, made on the day of the walk, once its "late" time has passed
 * (by default 10:15 IST), as `admin`, `owner`, then `staff`:
 *
 * - `admin`: their day starts late, and their phone's note says it first tried in time with no network, as
 *   MaxOff sends it. Started late for another walk already: the note is added to that day. A day starts
 *   once, so the Crew member's is left for the walk to start.
 * - `owner`: the Crew member is asked to stay late today, before they start.
 * - `staff`: makes nothing; says whether their day is still unstarted.
 *
 * Run as `admin` the day before too, there is a Late in an end-of-day report that is already saved: the
 * walk clears it and finds the report marked. Everything goes through the member's own session, so the
 * app's own rules decide. No setting is changed.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test("what the walk of v7.2 needs", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
  await page.goto(HOME);
  await hydrated(page);
  await justLooking(page);
  const api = await asMember(page);

  if (ROLE === "owner") {
    const crew = await crewMember(api);
    const [settings] = await api<{ working_hours_on: boolean; work_end_time: string }[]>(
      "org_settings?select=working_hours_on,work_end_time",
    );
    expect(settings!.working_hours_on, "Settings → the working hours are on").toBe(true);
    const until = settings!.work_end_time < "20:00" ? "20:00" : "23:00";
    if ((await plansAhead(api, crew)).every((plan) => plan.work_date !== todayIST())) {
      await api("rpc/attendance_stay_plan_set", {
        member_id: crew,
        work_date: todayIST(),
        until: `${todayIST()}T${until}:00+05:30`,
      });
    }
    const [plan] = await plansAhead(api, crew);
    expect(plan?.work_date, "the Crew member has started: today's own Stay until has it").toBe(
      todayIST(),
    );
    expect((await waitingLates(api)).length, "run it as admin first").toBeGreaterThan(0);
    return;
  }

  const hours = await ownHours(api);
  expect(hours.rules_on && hours.late_applies, "a working day, with the working hours on").toBe(
    true,
  );
  const late = new Date(hours.late_after).getTime();
  expect(systemClock().getTime(), "too early: nobody is late yet").toBeGreaterThan(late + 60_000);
  const day = await ownDay(api);
  if (ROLE === "staff") {
    expect(
      day?.started_at ?? null,
      "the walk starts the Crew member's day: it must wait",
    ).toBeNull();
    return;
  }

  // Started late earlier today, for another walk, and still waiting: the note can come afterwards too.
  if (!day?.started_at) await api("rpc/attendance_start_day", {});
  if (day?.offline_in_time == null) {
    // Five minutes before it would have been late, by a phone whose clock is right.
    const noted = await api<boolean>("rpc/attendance_note_offline_try", {
      tried_at: new Date(late - 5 * 60_000).toISOString(),
      phone_now: systemClock().toISOString(),
    });
    expect(noted, "they started on time today, or the Owner has decided the day").toBe(true);
    await api("rpc/attendance_late_reason", { reason: REASON });
  }
  const made = await ownDay(api);
  expect(made, "a Late that waits, first tried in time").toMatchObject({
    state: "pending_review",
    offline_in_time: true,
    late_cleared_at: null,
  });
  process.stdout.write(
    `first tried ${formatIST(new Date(late - 5 * 60_000), "h:mm a")}, ${made!.late_minutes} minutes late\n`,
  );
});
