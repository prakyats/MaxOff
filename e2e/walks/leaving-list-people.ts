import { istInstant, todayIST, addISTDays, isISTTime } from "../../src/core/time";
import { type Api } from "./as-member";

/**
 * The walk of "When somebody leaves" makes its own people on staging: freelancers named "Walk …", who
 * have no sign-in and no email, with their own tasks. Nobody else's record is ever touched.
 */
export type WalkPeople = { leaver: string; taker: string; tasks: string[]; name: string };

type Row = { id: string };
const named = (name: string) => `full_name=eq.${encodeURIComponent(name)}`;

/** A walk's freelancer, active again if an earlier walk let them leave. */
async function person(api: Api, name: string): Promise<string> {
  const [coordinator] = await api<Row[]>(
    "members?role=in.(admin,staff)&engagement=eq.permanent&status=eq.active&select=id&order=created_at.asc&limit=1",
  );
  const [there] = await api<(Row & { status: string })[]>(
    `members?${named(name)}&select=id,status&limit=1`,
  );
  if (!there) {
    return api<string>("rpc/member_add_freelancer", {
      full_name: name,
      coordinator_id: coordinator!.id,
    });
  }
  if (there.status !== "active") {
    await api("rpc/member_set_coordinator", {
      member_id: there.id,
      coordinator_id: coordinator!.id,
    });
    await api("rpc/member_reactivate", { member_id: there.id });
  }
  return there.id;
}

/** Somebody with three open tasks, one of them shared, and somebody who can take them. */
export async function makePeople(api: Api, mark: string): Promise<WalkPeople> {
  const name = `Walk Leaver ${mark}`;
  await settlePeople(api, mark);
  const leaver = await person(api, name);
  const taker = await person(api, `Walk Taker ${mark}`);
  const [type] = await api<Row[]>(
    "task_types?name=eq.Normal&archived_at=is.null&select=id&limit=1",
  );
  const at = "18:00";
  if (!isISTTime(at)) throw new Error("not a time");
  const due = istInstant(addISTDays(todayIST(), 5), at);
  const tasks: string[] = [];
  for (const [what, people] of [
    ["Reel", [leaver]],
    ["Poster", [leaver]],
    ["Plan", [leaver, taker]],
  ] as const) {
    tasks.push(
      await api<string>("rpc/task_create", {
        title: `Walk ${mark} · ${what}`,
        description: null,
        task_type_id: type!.id,
        client_id: null,
        priority: "medium",
        due_at: due,
        assignee_ids: people,
        primary_owner_id: leaver,
      }),
    );
  }
  return { leaver, taker, tasks, name };
}

/** A task whose lead has left: today's own call deactivates and hands nothing over. */
export async function makeGone(api: Api, mark: string): Promise<string> {
  const gone = await person(api, `Walk Gone ${mark}`);
  const [type] = await api<Row[]>(
    "task_types?name=eq.Normal&archived_at=is.null&select=id&limit=1",
  );
  const at = "18:00";
  if (!isISTTime(at)) throw new Error("not a time");
  const task = await api<string>("rpc/task_create", {
    title: `Walk ${mark} · Banner`,
    description: null,
    task_type_id: type!.id,
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 5), at),
    assignee_ids: [gone],
    primary_owner_id: gone,
  });
  await api("rpc/member_deactivate", { member_id: gone });
  return task;
}

/** The walk's open tasks are cancelled and its people leave; nothing is deleted (CLAUDE.md rule 9). */
export async function settlePeople(api: Api, mark: string): Promise<void> {
  const title = encodeURIComponent(`Walk ${mark} · *`);
  for (const { id } of await api<Row[]>(
    `tasks?title=like.${title}&state=not.in.(completed,cancelled)&select=id`,
  )) {
    await api("rpc/task_cancel", { task_id: id, reason: "The walk is over" });
  }
  for (const who of ["Leaver", "Taker", "Gone"]) {
    for (const { id } of await api<Row[]>(
      `members?${named(`Walk ${who} ${mark}`)}&status=eq.active&select=id`,
    )) {
      await api("rpc/member_deactivate", { member_id: id });
    }
  }
}
