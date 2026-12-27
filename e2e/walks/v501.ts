import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import { type Api } from "./as-member";

/**
 * What the walk of v5.0.1 needs on staging (docs/handoff/v501-owner-walk-script.md), all of it named "Walk …": two
 * freelancers without a sign-in, two clients of the Owner's and a few tasks. Nobody else's record is touched.
 */
export const LONG_PERSON = "Walk Venkatanarasimha Krishnamurthy";
export const ONE_TASK = "Walk Onetask";
export const LONG_CLIENT = "Walk Harbour Dental and Orthodontic Care of Koramangala";
export const SHORT_CLIENT = "Walk Kite";
export const TASKS = {
  hand: "Walk repairs · For them",
  laptop: "Walk repairs · For them, script laptop",
  phone: "Walk repairs · For them, script phone",
  one: "Walk repairs · The only one",
  files: "Walk repairs · Mine, with files",
  link: "Walk repairs · Mine, without files",
};

type Row = { id: string; state: string; status: string; primary_owner_id: string };
const is = (column: string, value: string) => `${column}=eq.${encodeURIComponent(value)}`;

export const personId = async (api: Api, name: string) =>
  (await api<Row[]>(`members?${is("full_name", name)}&status=eq.active&select=id&limit=1`))[0]?.id;
export const clientId = async (api: Api, name: string) =>
  (await api<Row[]>(`clients?${is("name", name)}&select=id&limit=1`))[0]?.id;
export const openTask = async (api: Api, title: string) =>
  (
    await api<Row[]>(
      `tasks?${is("title", title)}&state=not.in.(completed,cancelled)&select=id,state,primary_owner_id&limit=1`,
    )
  )[0];

/** The Crew member the walks sign in as looks after the freelancers. */
async function person(api: Api, name: string): Promise<string> {
  const [crew] = await api<Row[]>(
    "members?role=eq.staff&status=eq.active&select=id&order=created_at.asc&limit=1",
  );
  const [there] = await api<Row[]>(`members?${is("full_name", name)}&select=id,status&limit=1`);
  if (!there)
    return api<string>("rpc/member_add_freelancer", { full_name: name, coordinator_id: crew!.id });
  const theirs = await api<{ coordinator_id: string }[]>(
    `member_coordinators?member_id=eq.${there.id}&to_at=is.null&select=coordinator_id`,
  );
  // The one who has them already is refused a second time.
  if (!theirs.some((one) => one.coordinator_id === crew!.id))
    await api("rpc/member_set_coordinator", { member_id: there.id, coordinator_id: crew!.id });
  if (there.status !== "active") await api("rpc/member_reactivate", { member_id: there.id });
  return there.id;
}

async function client(api: Api, name: string, owner: string): Promise<void> {
  // The Owner adds a client as a draft, as New client does.
  if (!(await clientId(api, name))) await api("clients", { name });
  const [there] = await api<Row[]>(`clients?${is("name", name)}&select=id,state&limit=1`);
  if (there!.state === "draft") {
    await api("rpc/client_assign_admin", { client_id: there!.id, admin_id: owner });
    await api("rpc/client_activate", { client_id: there!.id });
  } else if (there!.state !== "active") {
    await api("rpc/client_reactivate", { client_id: there!.id });
  }
}

/** As the Owner: makes what is missing. False where staging has no task type without files. */
export async function makeRepairs(api: Api): Promise<boolean> {
  const [me] = await api<Row[]>("members?role=eq.owner&status=eq.active&select=id&limit=1");
  const type = async (takesFiles: boolean) =>
    (
      await api<Row[]>(
        `task_types?has_handin=is.${takesFiles}&kind=neq.event&archived_at=is.null&select=id&order=position&limit=1`,
      )
    )[0]?.id;
  const [withFiles, without] = [await type(true), await type(false)];
  const long = await person(api, LONG_PERSON);
  const one = await person(api, ONE_TASK);
  await client(api, LONG_CLIENT, me!.id);
  await client(api, SHORT_CLIENT, me!.id);
  for (const [title, who, of] of [
    [TASKS.hand, long, withFiles],
    [TASKS.laptop, long, withFiles],
    [TASKS.phone, long, withFiles],
    [TASKS.one, one, withFiles],
    [TASKS.files, me!.id, withFiles],
    [TASKS.link, me!.id, without],
  ] as const) {
    if (!of || (await openTask(api, title))) continue;
    const id = await api<string>("rpc/task_create", {
      title,
      description: null,
      task_type_id: of,
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 5), "18:00"),
      assignee_ids: [who],
      primary_owner_id: who,
    });
    if (who !== me!.id) continue;
    await api("rpc/task_acknowledge", { task_id: id });
    await api("rpc/task_start", { task_id: id });
  }
  return without !== undefined;
}

/** As the Crew member who looks after them: the freelancer's task for the Owner's hand is started. */
export async function startForThem(api: Api): Promise<void> {
  const task = await openTask(api, TASKS.hand);
  if (task?.state !== "todo") return;
  const who = task.primary_owner_id;
  await api("rpc/task_acknowledge", { task_id: task.id, on_behalf_of: who });
  await api("rpc/task_start", { task_id: task.id, on_behalf_of: who });
}

/** As the Owner: the tasks are cancelled, the clients closed, the people leave; nothing is deleted (CLAUDE.md rule 9). */
export async function settleRepairs(api: Api): Promise<void> {
  for (const title of Object.values(TASKS)) {
    for (let task = await openTask(api, title); task; task = await openTask(api, title))
      await api("rpc/task_cancel", { task_id: task.id, reason: "The walk is over" });
  }
  for (const name of [LONG_CLIENT, SHORT_CLIENT]) {
    const [there] = await api<Row[]>(`clients?${is("name", name)}&select=id,state&limit=1`);
    if (there?.state === "active")
      await api("rpc/client_close", { client_id: there.id, reason: "The walk is over" });
  }
  for (const name of [LONG_PERSON, ONE_TASK]) {
    const id = await personId(api, name);
    if (id) await api("rpc/member_deactivate", { member_id: id });
  }
}
