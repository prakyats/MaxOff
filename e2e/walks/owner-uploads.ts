import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import type { Api } from "./as-member";

/**
 * What the Owner's own walk of the Uploads release uses on staging: three tasks of the test Admin's for the
 * test Crew member, a shoot tomorrow from 11 am to 1 pm each. `owner-uploads-items.walk.ts` makes them,
 * `owner-uploads.walk.ts` plays the prompt's steps on them, `owner-uploads-clear.walk.ts` takes them away.
 */
export const MARK = "WALK Uploads";
/** Handed in with many files and one by link, checked by the Admin: the Owner sends it back. */
export const TO_SEND_BACK = `${MARK} · Shelf photos`;
/** Sent back once, handed in again, checked by the Admin: the Owner approves it. */
export const TO_APPROVE = `${MARK} · Gift box shoot`;
/** Nobody has touched it: the Admin adds a file, the Crew member does it. */
export const TO_START = `${MARK} · Store opening`;

export const PLACE = "Walk studio, 2nd floor";
export const SENDER = "Walk Sender";
export const NOTE = "All shelves are in. The last two are from the balcony.";
const BRIEF = [
  "Photos of every shelf, front and side, with the price cards turned away.",
  "Start with the top row: the light is best there before noon.",
  "The owner of the store wants the counter in two of them, and no faces of guests.",
  "The logo stands at the end only, never over the product.",
  "How it should look: https://example.com/shelf-look",
  "Send everything the same evening.",
].join("\n\n");
export const STAGES = ["Set up", "Shoot", "Pack up"];

type WalkTask = { id: string; title: string; state: string };

/** The walk's tasks that are still open; another walk's, by its own mark. */
export const openTasks = (api: Api, mark = MARK) =>
  api<WalkTask[]>(
    `tasks?title=like.${encodeURIComponent(`${mark} · *`)}&state=not.in.(completed,cancelled)&select=id,title,state`,
  );

/** Cancels them with a reason, through the member's own session: nothing is deleted. */
export async function cancelOpen(api: Api, reason: string, mark = MARK): Promise<string[]> {
  const left = await openTasks(api, mark);
  for (const { id } of left) await api("rpc/task_cancel", { task_id: id, reason });
  return left.map(({ title, state }) => `${title} (${state})`);
}

/** One of the three, made as the Admin who is signed in. */
export async function makeTask(api: Api, title: string, crew: string, admin: string) {
  // Only a type that takes files has an Uploads place (Settings, Task types).
  const [type] = await api<{ id: string }[]>(
    "task_types?has_handin=eq.true&kind=eq.event&archived_at=is.null&select=id&order=position&limit=1",
  );
  if (!type) throw new Error("No kind of shoot or visit takes files here (Settings, Task types).");
  const day = addISTDays(todayIST(), 1);
  await api("rpc/task_create", {
    title,
    description: BRIEF,
    task_type_id: type.id,
    client_id: null,
    priority: "medium",
    due_at: istInstant(day, "13:00"),
    assignee_ids: [crew],
    primary_owner_id: crew,
    approving_admin_id: admin,
    event_date: day,
    event_start_at: istInstant(day, "11:00"),
    event_end_at: istInstant(day, "13:00"),
    location: PLACE,
    purpose: null,
    stages: STAGES,
    reminder_rules: null,
  });
}
