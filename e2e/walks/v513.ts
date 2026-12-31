import { randomBytes } from "node:crypto";

import { type Locator } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { addISTDays, type ISODate, istInstant, systemClock, todayIST } from "../../src/core/time";
import { type Api } from "./as-member";

/**
 * The practice people of v5.1.3's walk ("Leaving early on one line"), of the walk's own on staging, made once and used
 * again; nobody else's record is touched. Their days and asks are written as the person's taps would have left them,
 * some days back, because an ask is only over once its day is. Settled by the app's own rules (`settle`), and the
 * people switched off by `v513-clear`; nothing is deleted.
 *
 * - Kabir, yesterday: late, asked to leave, never answered, never ended the day.
 * - Farah, two days back: asked, left after half an hour without an answer.
 * - Dev, three days back: his day was approved in the morning, asked at 5:29 pm, never answered.
 * - Zoya, today: asked just now and waits (her day goes on until 11:30 pm).
 */
export const PEOPLE = {
  kabir: "Walk Kabir",
  farah: "Walk Farah",
  dev: "Walk Dev",
  zoya: "Walk Zoya",
} as const;
export type Who = keyof typeof PEOPLE;
const ALL = Object.keys(PEOPLE) as Who[];
const emailOf = (who: Who) => `walk-early-${who}@maxoff.invalid`;
const WHY = "The walk is over";
type Row = { id: string };

/** The day each one's line is about. */
export const dayOf = (who: Who): ISODate =>
  addISTDays(todayIST(), { kabir: -1, farah: -2, dev: -3, zoya: 0 }[who]);

const clients = () =>
  stagingClients({
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey:
      process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
function sure(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

const known = async (owner: Api, who: Who) =>
  (
    await owner<(Row & { status: string })[]>(
      `members?email=eq.${encodeURIComponent(emailOf(who))}&select=id,status&limit=1`,
    )
  )[0];

/** The person, active, on the team for some weeks: attendance starts the day after joining. */
async function person(owner: Api, who: Who): Promise<string> {
  const there = await known(owner, who);
  if (there) {
    if (there.status === "deactivated")
      await owner("rpc/member_reactivate", { member_id: there.id });
    return there.id;
  }
  const { service, anon } = clients();
  const password = randomBytes(18).toString("base64url");
  // Confirmed here, so no email is sent.
  const { data, error } = await service.auth.admin.createUser({
    email: emailOf(who),
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`${PEOPLE[who]} was not made: ${error.message}`);
  await owner("rpc/member_invite", {
    user_id: data.user.id,
    email: emailOf(who),
    full_name: PEOPLE[who],
    role: "staff",
  });
  await anon.auth.signInWithPassword({ email: emailOf(who), password });
  sure(`${PEOPLE[who]} did not join`, (await anon.rpc("member_accept_invite")).error);
  await anon.auth.signOut();
  sure(
    `${PEOPLE[who]} has no earlier days`,
    (
      await service
        .from("members")
        .update({ joined_at: "2026-11-01T06:00:00Z" })
        .eq("id", data.user.id)
    ).error,
  );
  return data.user.id;
}

/** Everyone with their day and their ask, as if no walk had been here. */
export async function make(owner: Api): Promise<Record<Who, string>> {
  const { service } = clients();
  const ids = {} as Record<Who, string>;
  const [org] = await owner<Row[]>("organizations?select=id&limit=1");
  const [me] = await owner<Row[]>("members?role=eq.owner&status=eq.active&select=id&limit=1");
  for (const who of ALL) {
    const id = await person(owner, who);
    ids[who] = id;
    await settle(owner, who);
    const date = dayOf(who);
    const at = (time: string) => istInstant(date, time);
    const now = systemClock().toISOString();
    const { data, error } = await service
      .from("attendance_days")
      .upsert(
        {
          member_id: id,
          work_date: date,
          submitted_choice: "present",
          submitted_at: at("09:48"),
          started_at: who === "zoya" ? now : at("09:48"),
          ended_at: who === "farah" ? at("17:46") : null,
          end_not_recorded: who === "kabir" || who === "dev",
          late_minutes: who === "kabir" ? 31 : null,
          late_reason: who === "kabir" ? "Traffic" : null,
          stay_until: who === "zoya" ? at("23:30") : null,
          ...(who === "dev"
            ? {
                state: "approved",
                final_status: "present",
                decided_by: me!.id,
                decided_at: at("11:00"),
              }
            : { state: "pending_review", final_status: null, decided_by: null, decided_at: null }),
          decision_reason: null,
        },
        { onConflict: "member_id,work_date" },
      )
      .select("id")
      .single();
    if (error) throw new Error(`${PEOPLE[who]} has no day: ${error.message}`);
    sure(
      `${PEOPLE[who]} has no ask`,
      (
        await service.from("early_leave_requests").insert({
          org_id: org!.id,
          member_id: id,
          day_id: data.id,
          requested_at: who === "zoya" ? now : at("17:29"),
          reason: who === "zoya" ? "Family function tonight" : "Tasks finished",
          end_at: at("18:00"),
          state: who === "farah" ? "left_unanswered" : "waiting",
          left_at: who === "farah" ? at("17:46") : null,
        })
      ).error,
    );
  }
  return ids;
}

/** As the Owner, by the app's own rules: an open ask answered, a waiting day approved. */
async function settle(owner: Api, who: Who): Promise<void> {
  const there = await known(owner, who);
  if (!there) return;
  const of = `member_id=eq.${there.id}`;
  for (const { id } of await owner<Row[]>(
    `early_leave_requests?${of}&state=in.(waiting,left_unanswered)&select=id`,
  ))
    await owner("rpc/early_leave_decide", { request_id: id, decision: "approve" });
  for (const { id } of await owner<Row[]>(
    `attendance_days?${of}&state=eq.pending_review&select=id`,
  ))
    await owner("rpc/attendance_decide", { day_id: id, decision: "approve" });
}

/** Everyone settled and switched off; how many were still active. */
export async function clear(owner: Api): Promise<number> {
  let active = 0;
  for (const who of ALL) {
    await settle(owner, who);
    const there = await known(owner, who);
    if (there?.status !== "active") continue;
    active += 1;
    await owner("rpc/member_deactivate", { member_id: there.id, reason: WHY });
  }
  return active;
}

/** The day and its ask, as the database has them. */
export async function stands(owner: Api, id: string, date: ISODate) {
  const [day] = await owner<
    {
      state: string;
      ended_at: string | null;
      early_leave_requests: { state: string; requested_at: string }[];
    }[]
  >(
    `attendance_days?member_id=eq.${id}&work_date=eq.${date}&select=state,ended_at,early_leave_requests(state,requested_at)&early_leave_requests.order=created_at.desc&early_leave_requests.limit=1`,
  );
  return { day: day!.state, ended: day!.ended_at, ask: day!.early_leave_requests[0]!.state };
}

/** Lines of text an element takes. */
export const linesOf = (target: Locator) =>
  target.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
  });
