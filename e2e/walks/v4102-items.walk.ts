import { expect, type Page, test } from "@playwright/test";

import { addISTDays, istInstant, todayIST } from "../../src/core/time";
import { expectSettled, hydrated } from "../helpers";
import { justLooking } from "./role";

/**
 * What the Owner's walk of v4.10.2 needs on staging (docs/handoff/fix-taps-text-walk.md), all of it
 * named "WALK v4102". Run it as `staff` first (two leave requests), then as `owner` (a project with
 * open deliverables, and a task that asks for files for each active Crew member, so any test login
 * finds its own), then as `staff` again (its task is noted and started). Each run makes only what is
 * missing, through the member's own session, so the app's own rules decide; and it looks at each
 * thing on the preview, as the Owner will.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const MARK = "WALK v4102";
const REQUESTS = 2;

type Api = <T>(path: string, body?: Record<string, unknown>) => Promise<T>;

/** PostgREST as the signed-in member: the token the app itself uses, from the walk's cookies. */
async function asMember(page: Page): Promise<Api> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const apikey =
    process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const chunks = (await page.context().cookies())
    .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const raw = decodeURIComponent(chunks.map((cookie) => cookie.value).join(""));
  const json = Buffer.from(raw.replace(/^base64-/, ""), "base64url").toString("utf8");
  const { access_token: token } = JSON.parse(json) as { access_token: string };
  return async <T>(path: string, body?: Record<string, unknown>) => {
    const answer = await fetch(`${url}/rest/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: { apikey, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : null,
    });
    const text = await answer.text();
    if (!answer.ok) throw new Error(`${path.split("?")[0] ?? path}: ${answer.status} ${text}`);
    return (text ? JSON.parse(text) : null) as T;
  };
}

/** Signed in, live, and past "Started working?" (answered with Just looking, which records nothing). */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await expectSettled(page);
}

const like = encodeURIComponent(`${MARK}*`);

test.beforeEach(({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "made once, at the laptop width");
});

test("the test Crew member's two leave requests wait for the Owner", async ({ page }) => {
  test.skip(ROLE !== "staff", "asked for as the Crew member");
  await open(page, "/leave");
  await justLooking(page);
  const api = await asMember(page);
  const waiting = async () =>
    (await api<{ id: string }[]>(`leave_requests?reason=like.${like}&state=eq.submitted&select=id`))
      .length;
  // Far enough ahead to disturb nothing; a day that is refused (a day off, a leave already there)
  // gives way to the next.
  let refused = "";
  for (let day = 35; day < 75 && (await waiting()) < REQUESTS; day += 1) {
    const date = addISTDays(todayIST(), day);
    await api("rpc/leave_submit", {
      type: "leave",
      start_date: date,
      end_date: date,
      reason: `${MARK} · for the Owner's walk`,
    }).catch((error: Error) => (refused = error.message));
  }
  expect(await waiting(), `two requests wait. ${refused}`).toBeGreaterThanOrEqual(REQUESTS);
});

test("the test Crew member's task is noted and started, so Mark done is its next step", async ({
  page,
}) => {
  test.skip(ROLE !== "staff", "as the Crew member");
  await open(page, "/tasks");
  await justLooking(page);
  const api = await asMember(page);
  const [task] = await api<{ id: string; state: string }[]>(
    `tasks?title=like.${like}&state=in.(todo,in_progress)&select=id,state&limit=1`,
  );
  test.skip(!task, "not made yet: run this as owner first");
  if (task!.state === "todo") {
    await api("rpc/task_acknowledge", { task_id: task!.id }).catch(() => null);
    await api("rpc/task_start", { task_id: task!.id });
  }
  await open(page, `/tasks/${task!.id}`);
  await expect(page.locator('[data-slot="handin-card"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark done" }).first()).toBeVisible();
});

test("the project with open deliverables and the tasks that ask for files are there", async ({
  page,
}) => {
  test.skip(ROLE !== "owner", "made as the Owner");
  await open(page, "/today");
  const api = await asMember(page);

  type Project = { id: string; client_id: string };
  const found = () =>
    api<Project[]>(
      `projects?name=like.${like}&state=in.(open,in_progress)&select=id,client_id&limit=1`,
    );
  if ((await found()).length === 0) {
    const [client] = await api<{ id: string }[]>(
      "clients?state=eq.active&select=id&order=created_at&limit=1",
    );
    expect(client, "staging has an active client").toBeDefined();
    await api("rpc/project_create", {
      client_id: client!.id,
      name: `${MARK} · Reels`,
      recurrence: "monthly",
      stages: [],
      items: [1, 2, 3, 4].map((n) => `${MARK} · Reel ${n}`),
    });
  }
  const [project] = await found();
  expect(project, "the project is there").toBeDefined();

  const [type] = await api<{ id: string }[]>(
    "task_types?has_handin=eq.true&kind=neq.event&archived_at=is.null&select=id&order=position&limit=1",
  );
  expect(type, "a type that asks for files").toBeDefined();
  const crew = await api<{ id: string }[]>(
    "members?role=eq.staff&status=eq.active&select=id&order=created_at&limit=4",
  );
  const tasksOf = (id: string) =>
    api<{ id: string }[]>(
      `tasks?title=like.${like}&primary_owner_id=eq.${id}&state=in.(todo,in_progress,changes_requested)&select=id`,
    );
  for (const [n, member] of crew.entries()) {
    if ((await tasksOf(member.id)).length > 0) continue;
    await api("rpc/task_create", {
      title: `${MARK} · Photo for the walk${n === 0 ? "" : ` ${n + 1}`}`,
      description: null,
      task_type_id: type!.id,
      client_id: null,
      priority: "medium",
      due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
      assignee_ids: [member.id],
      primary_owner_id: member.id,
      approving_admin_id: null,
    });
  }

  // As the Owner will meet them.
  await open(page, `/clients/${project!.client_id}/projects/${project!.id}`);
  await expect(
    page.locator('[data-slot="item-row"]').getByRole("button", { name: "Mark done" }).first(),
  ).toBeVisible();
  const [task] = await tasksOf(crew[0]!.id);
  // Its Files card is the Crew member's until something is handed in: the staff run looks at it.
  await open(page, `/tasks/${task!.id}`);
  await expect(page.getByRole("heading", { level: 1, name: MARK })).toBeVisible();
  await open(page, "/approvals");
  const requests = page.locator('[data-slot="approval-group"][data-group="leave"]');
  await expect(requests.locator('[data-slot="approval-row"]').first()).toBeVisible();
});
