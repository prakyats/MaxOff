import { type Api } from "./as-member";

/** The measuring walk's own people and tasks (`v511-taps.walk.ts`), and how they are taken back. */
export const CREW = { email: "walk-meera@maxoff.invalid", name: "Walk Meera" };
export const FREELANCER = "Walk Taps";
export const TITLE = "Walk taps";
export type Row = { id: string; status: string };
export const is = (column: string, value: string) => `${column}=eq.${encodeURIComponent(value)}`;

/** Everything of this walk's is settled; a second time finds nothing. */
export async function settle(owner: Api): Promise<void> {
  for (const { id } of await owner<Row[]>(
    `tasks?title=like.${encodeURIComponent(`${TITLE} *`)}&state=not.in.(completed,cancelled)&select=id`,
  ))
    await owner("rpc/task_cancel", { task_id: id, reason: "The walk is over" });
  // The freelancer first: somebody who looks after one can't be switched off.
  for (const by of [is("full_name", FREELANCER), is("email", CREW.email)]) {
    const [one] = await owner<Row[]>(`members?${by}&select=id,status`);
    if (one?.status === "active")
      await owner("rpc/member_deactivate", { member_id: one.id, reason: "The walk is over" });
  }
}
