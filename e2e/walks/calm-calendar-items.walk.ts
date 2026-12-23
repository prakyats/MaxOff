import { expect, test } from "@playwright/test";

import { addISTDays, istInstant } from "../../src/core/time";
import { hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  LEAVE,
  type Leave,
  leavePath,
  MEETING,
  PLACE,
  SHOOT,
  walkDay,
} from "./calm-calendar-items";
import { taskPath, type WalkTask } from "./calm-today-items";
import { HOME } from "./role";

/**
 * Makes what the Owner's walk of the calm Calendar needs on staging, through each member's own session, so the
 * app's own rules decide. A run each as `admin` (a shoot), `owner` (a meeting) and `staff` (a day off asked
 * for), in that order: the two bookings are on the next working day. What is there already is left as it is. People
 * are found by their id: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test.skip(({ isMobile }) => isMobile, "made once, at the laptop width");

const idOf = async (api: Api, path: string, what: string): Promise<string> => {
  const [row] = await api<{ id: string }[]>(`${path}&select=id&limit=1`);
  expect(row, what).toBeDefined();
  return row!.id;
};

test("what the walk needs is there", async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const day = await walkDay(api);
  // The date alone: the Owner's prompt names it.
  process.stdout.write(`the walk's day: ${day}\n`);

  if (ROLE === "staff") {
    let refused = "";
    for (let ahead = 1; ahead < 15; ahead += 1) {
      if ((await api<Leave[]>(leavePath)).length > 0) break;
      const date = addISTDays(day, ahead);
      await api("rpc/leave_submit", {
        type: "leave",
        start_date: date,
        end_date: date,
        reason: LEAVE,
      }).catch((error: Error) => (refused = error.message));
    }
    expect((await api<Leave[]>(leavePath)).length, `a day off waits. ${refused}`).toBe(1);
    return;
  }

  const [title, type, from, to] =
    ROLE === "admin"
      ? ([SHOOT, "Shoot / Site Visit", "11:00", "13:00"] as const)
      : ([MEETING, "Meeting", "16:00", "17:00"] as const);
  if ((await api<WalkTask[]>(taskPath(title))).length === 0) {
    const crew = await idOf(
      api,
      "member_directory?role=eq.staff&status=eq.active&order=created_at",
      "a Crew member",
    );
    await api("rpc/task_create", {
      title,
      description: null,
      task_type_id: await idOf(
        api,
        `task_types?name=eq.${encodeURIComponent(type)}&archived_at=is.null`,
        `type ${type}`,
      ),
      client_id:
        ROLE === "admin"
          ? await idOf(api, "clients?state=eq.active&order=name", "an active client")
          : null,
      priority: "medium",
      approving_admin_id: null,
      assignee_ids: [crew],
      primary_owner_id: crew,
      event_date: day,
      event_start_at: istInstant(day, from),
      event_end_at: istInstant(day, to),
      due_at: istInstant(day, to),
      ...(ROLE === "admin" ? { location: PLACE } : {}),
    });
  }
  expect((await api<WalkTask[]>(taskPath(title))).length, title).toBe(1);
});
