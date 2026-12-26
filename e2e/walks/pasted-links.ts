import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import type { Api } from "./as-member";

/**
 * What the Owner's walk of "Paste a Drive link" uses: two tasks of the test Admin's for the test Crew member,
 * who aren't late whenever it is walked. `pasted-links-items.walk.ts` makes them, `pasted-links.walk.ts` plays
 * the prompt's steps on them, `pasted-links-clear.walk.ts` takes them away.
 */
export const MARK = "WALK Links";
/** The Crew member pastes both links here and marks it done; the Admin sends it back. */
export const HANDED_IN = `${MARK} · Shop opening`;
/** The Admin, who isn't on it, pastes here; the Owner looks. */
export const RUN_BY_ADMIN = `${MARK} · Store walls`;

/** The folder open to anyone, three pictures; the one open to nobody yet, one picture. */
export const OPEN = "Walk shoot";
export const PRIVATE = "Walk private";

/** Both tasks, made as the Admin who is signed in. */
export async function makeTasks(api: Api, crew: string, admin: string): Promise<void> {
  const [type] = await api<{ id: string }[]>(
    "task_types?has_handin=eq.true&kind=eq.normal&archived_at=is.null&select=id&order=position&limit=1",
  );
  if (!type) throw new Error("No plain kind of task takes files here (Settings, Task types).");
  for (const title of [HANDED_IN, RUN_BY_ADMIN]) {
    await api("rpc/task_create", {
      title,
      description: "The files are in the sender's Google Drive.",
      task_type_id: type.id,
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 7), "18:00"),
      assignee_ids: [crew],
      primary_owner_id: crew,
      approving_admin_id: admin,
    });
  }
}
