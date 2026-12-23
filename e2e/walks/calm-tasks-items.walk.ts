import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { type Api, asMember } from "./as-member";
import {
  at,
  BRIEF,
  CAPTIONS,
  dayAfter,
  FILM,
  IDEA,
  ideaPath,
  PHOTOS,
  PLACE,
  PLAN,
  tomorrow,
} from "./calm-tasks-items";
import { taskPath, type WalkTask } from "./calm-today-items";
import { HOME } from "./role";

/**
 * Makes what the Owner's walk of the calm Tasks needs on staging, through each member's own session, so the
 * app's own rules decide. Run it as `admin` (three tasks), as `owner` (one), then as `staff` (notes theirs,
 * hands one in, suggests one). A task that is there already is left as it is. The dates are tomorrow's: make
 * them on the day of the walk. People are found by their id: CI's logs are public.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test.skip(({ isMobile }) => isMobile, "made once, at the laptop width");

const idOf = async (api: Api, path: string, what: string): Promise<string> => {
  const [row] = await api<{ id: string }[]>(`${path}&select=id&limit=1`);
  expect(row, what).toBeDefined();
  return row!.id;
};
/** The first active person of a role: the one the walks sign in as. */
const person = (api: Api, role: "owner" | "admin" | "staff") =>
  idOf(api, `member_directory?role=eq.${role}&status=eq.active&order=created_at`, `a ${role}`);
const type = (api: Api, name: string) =>
  idOf(api, `task_types?name=eq.${encodeURIComponent(name)}&archived_at=is.null`, `type ${name}`);

async function make(api: Api, title: string, fields: Record<string, unknown>): Promise<void> {
  if ((await api<WalkTask[]>(taskPath(title))).length > 0) return;
  await api("rpc/task_create", {
    title,
    description: null,
    client_id: null,
    priority: "medium",
    approving_admin_id: null,
    ...fields,
  });
}

test("what the walk needs is there", async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  const find = async (title: string) => (await api<WalkTask[]>(taskPath(title)))[0];
  /** Noted by the member themself; whoever made a task for themself has noted it already. */
  const noted = async (title: string) => {
    const task = await find(title);
    expect(task, `${title}: not made yet, run this as admin and owner first`).toBeDefined();
    await api("rpc/task_acknowledge", { task_id: task!.id }).catch(() => null);
    return task!;
  };

  if (ROLE === "admin") {
    const [crew, admin, owner] = [
      await person(api, "staff"),
      await person(api, "admin"),
      await person(api, "owner"),
    ];
    await make(api, FILM, {
      description: BRIEF,
      task_type_id: await type(api, "Shoot / Site Visit"),
      client_id: await idOf(api, "clients?state=eq.active&order=name", "an active client"),
      assignee_ids: [crew, admin],
      primary_owner_id: crew,
      event_date: tomorrow,
      event_start_at: at(tomorrow, "14:00"),
      event_end_at: at(tomorrow, "16:00"),
      location: PLACE,
      due_at: at(dayAfter, "18:00"),
    });
    await noted(FILM);
    await make(api, PHOTOS, {
      task_type_id: await type(api, "Normal"),
      assignee_ids: [crew],
      primary_owner_id: crew,
      priority: "urgent",
      due_at: at(tomorrow, "18:00"),
    });
    await make(api, PLAN, {
      task_type_id: await type(api, "Meeting"),
      assignee_ids: [owner],
      primary_owner_id: owner,
      event_date: tomorrow,
      event_start_at: at(tomorrow, "16:30"),
      event_end_at: at(tomorrow, "17:30"),
      due_at: at(tomorrow, "17:30"),
    });
    for (const title of [FILM, PHOTOS, PLAN]) expect(await find(title), title).toBeDefined();
  }

  if (ROLE === "owner") {
    const crew = await person(api, "staff");
    await make(api, CAPTIONS, {
      task_type_id: await type(api, "Normal"),
      assignee_ids: [crew],
      primary_owner_id: crew,
      due_at: at(tomorrow, "18:00"),
    });
    expect(await find(CAPTIONS), CAPTIONS).toBeDefined();
  }

  if (ROLE === "staff") {
    await noted(FILM);
    await noted(CAPTIONS);
    const photos = await noted(PHOTOS);
    if (photos.state === "todo") await api("rpc/task_start", { task_id: photos.id });
    if (photos.state !== "submitted") {
      await api("rpc/task_submit_done", { task_id: photos.id, note: "Twelve dishes, two each." });
    }
    expect((await find(PHOTOS))?.state, "it waits for the Admin's check").toBe("submitted");
    if ((await api<{ id: string }[]>(ideaPath)).length === 0) {
      await api("rpc/task_request_create", { title: IDEA });
    }
    expect((await api<{ id: string }[]>(ideaPath)).length, "one suggestion waits").toBe(1);
  }
});
