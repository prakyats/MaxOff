import { createHash } from "node:crypto";

import type { APIRequestContext, TestInfo } from "@playwright/test";

import { encryptToken } from "../src/core/drive/token-crypto";
import { addISTDays, istInstant, systemClock, todayIST } from "../src/core/time";
import { E2E_DRIVE_TOKEN_KEY, FAKE_GOOGLE_URL } from "./fake-google-config";
import { expect, test } from "./fixtures";
import {
  memberIdOf,
  removeTasksTitled,
  rpcAs,
  serviceDelete,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  taskTypeId,
  USERS,
} from "./helpers";

/**
 * The copier of pasted Google Drive links (v5.5, WORKFLOWS §5D), whole: a person pastes a link, the real every-minute
 * route runs, and the pretend Google (`e2e/fake-google.ts`) holds somebody else's folder and the studio's Drive.
 * One story a test: what can happen to a folder while it is being copied, and what people then read. No page is
 * opened here; the screens have their own specs. The Drive connection is one row per organisation and the route
 * takes every link that is due, so this runs in the `push-cron` project, one test at a time (playwright.config.ts).
 */
const owner = USERS.owner;
const admin = USERS.admin;
const crew = USERS.staff;
const CRON_SECRET = process.env.CRON_SECRET ?? "e2e-only-cron-secret-not-used-anywhere-else";
const ACCOUNT = "fake-account";
const FOLDER = "application/vnd.google-apps.folder";
const DOC = "application/vnd.google-apps.document";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const prefixOf = (info: TestInfo) => `DC ${info.project.name} `;

const fakeGoogle = async (path: string): Promise<unknown> =>
  (await fetch(`${FAKE_GOOGLE_URL}/__fake/${path}`)).json();
const steer = (what: string, arg: Record<string, unknown> | string[]) =>
  fakeGoogle(`${what}/${encodeURIComponent(JSON.stringify(arg))}`);

type InDrive = {
  id: string;
  name: string;
  trashed: boolean;
  parents: string[];
  size: number;
  owner?: "other";
  gone?: true;
};
type Google = { files: InDrive[]; copied: string[]; violations: string[] };
const google = () => fakeGoogle("state") as Promise<Google>;

/** The studio's Drive, connected with permission for all of it, to the pretend Google. */
async function connect(): Promise<void> {
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  await fakeGoogle("reset");
  await serviceDelete("drive_folders?id=not.is.null");
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  await serviceInsert("drive_account", {
    org_id: org!.id,
    google_email: "test-drive@example.com",
    google_sub: ACCOUNT,
    refresh_token_encrypted: await encryptToken("fake-refresh", E2E_DRIVE_TOKEN_KEY),
    state: "connected",
    scopes: ["https://www.googleapis.com/auth/drive"],
    connected_by: await memberIdOf(owner.email),
    connected_at: systemClock().toISOString(),
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_000_000_000_000,
    quota_checked_at: systemClock().toISOString(),
  });
  await serviceInsert("drive_folders", {
    org_id: org!.id,
    account_sub: ACCOUNT,
    kind: "root",
    drive_folder_id: "fake-root",
    name: "MaxOff",
  });
}

let made = 0;
type Item = Partial<{
  parents: string[];
  size: number;
  md5: string;
  open: boolean;
  canCopy: boolean;
  canList: boolean;
  listed: boolean;
  mimeType: string;
  key: string;
}>;
/** Somebody else's file or folder at Google, open to anyone with its link unless it says not. */
async function theirs(name: string, item: Item = {}): Promise<string> {
  made += 1;
  const id = `src-${String(made).padStart(6, "0")}-${name.replace(/\W/g, "").slice(0, 20)}`;
  const size = item.size ?? 1_000 + made;
  await steer("add", {
    id,
    name,
    owner: "other",
    open: true,
    size,
    md5: createHash("md5").update(`${name}${size}`).digest("hex"),
    parents: [],
    ...item,
  });
  return id;
}
const folder = (name: string, parents: string[] = [], item: Item = {}) =>
  theirs(name, { mimeType: FOLDER, size: 0, parents, ...item });

/** A task the Owner gives the seeded Crew member, the seeded Admin approving it, started. */
async function task(info: TestInfo, name: string): Promise<string> {
  const crewId = await memberIdOf(crew.email);
  const id = await rpcAs<string>(owner.email, owner.password, "task_create", {
    title: `${prefixOf(info)}${name}`,
    description: null,
    task_type_id: await taskTypeId("Normal"),
    client_id: null,
    priority: "medium",
    due_at: istInstant(addISTDays(todayIST(), 3), "18:00"),
    assignee_ids: [crewId],
    primary_owner_id: crewId,
    approving_admin_id: await memberIdOf(admin.email),
  });
  await rpcAs(crew.email, crew.password, "task_acknowledge", { task_id: id });
  await rpcAs(crew.email, crew.password, "task_start", { task_id: id });
  return id;
}

const paste = (taskId: string, sourceId: string) =>
  rpcAs<string>(crew.email, crew.password, "drive_link_paste", {
    p_task_id: taskId,
    p_source_id: sourceId,
  });
const tap = (what: "start" | "retry" | "left_out" | "put_back", linkId: string) =>
  rpcAs(crew.email, crew.password, `drive_link_${what}`, { p_link_id: linkId });
const markDone = (taskId: string) =>
  rpcAs(crew.email, crew.password, "task_submit_done", { task_id: taskId });

type LinkRow = {
  state: string;
  problem: string | null;
  files_total: number;
  files_copied: number;
  files_refused: number;
  not_open: number;
  bytes_total: number;
  bytes_copied: number;
  version: number;
  files_handed_in: number | null;
  next_at: string | null;
  drive_id: string | null;
  drive_name: string | null;
  lease_token: string | null;
};
const link = async (id: string): Promise<LinkRow> =>
  (await serviceSelect<LinkRow>(`drive_links?id=eq.${id}&select=*`))[0]!;
const items = (id: string, filter = "") =>
  serviceSelect<{ id: string; name: string; path: string; state: string; reason: string | null }>(
    `drive_link_items?link_id=eq.${id}&kind=neq.folder&select=id,name,path,state,reason${filter}&order=path,name`,
  );
/** The link's turn has come (a day later, three hours later): what it waits for is over. */
const due = (id: string, patch: Record<string, unknown> = {}) =>
  serviceUpdate(`drive_links?id=eq.${id}`, { next_at: "2026-01-01T00:00:00Z", ...patch });
type Report = { on: boolean; links: number; copied: number; held: number };
/** The every-minute job, once. */
async function minute(request: APIRequestContext): Promise<Report> {
  const response = await request.post("/api/cron/drive-copy", {
    headers: { authorization: `Bearer ${CRON_SECRET}` },
    timeout: 120_000,
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as Report;
}

/** Google refuses the next copies for its daily limit; then the next day comes. */
const noMoreToday = () =>
  steer("copy-fault", {
    times: 999,
    status: 403,
    reason: "uploadLimitExceeded",
    message: "Upload limit exceeded.",
  });
async function nextDay(linkId: string): Promise<void> {
  await steer("copy-fault", { times: 0 });
  await serviceUpdate("drive_account?org_id=not.is.null", {
    copy_paused_until: "2026-01-01T00:00:00Z",
  });
  await due(linkId);
}

/** What is in a folder of the studio's Drive, by path; what is in the bin or deleted is left out. */
async function tree(rootId: string): Promise<string[]> {
  const { files } = await google();
  const walk = (id: string, path: string): string[] =>
    files
      .filter((file) => file.parents.includes(id) && !file.trashed && !file.gone)
      .flatMap((file) => [`${path}${file.name}`, ...walk(file.id, `${path}${file.name}/`)]);
  return walk(rootId, "").sort();
}
const taskFolder = async (taskId: string) =>
  (
    await serviceSelect<{ drive_folder_id: string }>(
      `drive_folders?task_id=eq.${taskId}&kind=eq.task&select=drive_folder_id`,
    )
  )[0]!.drive_folder_id;
const told = async (email: string, kind: string, taskId: string) =>
  serviceSelect<{ title: string; body: string | null }>(
    `notifications?recipient_id=eq.${await memberIdOf(email)}&kind=eq.${kind}&entity_id=eq.${taskId}&select=title,body`,
  );

test.beforeEach(async ({}, info) => {
  // The connection first: the tasks' folders, which point at them, go with it.
  await connect();
  await removeTasksTitled(prefixOf(info));
});
test.afterAll(async ({}, info) => {
  await serviceDelete("drive_folders?id=not.is.null");
  await serviceDelete("drive_folder_claims?account_sub=not.is.null");
  await serviceDelete("drive_account?org_id=not.is.null");
  await removeTasksTitled(prefixOf(info));
});

test("only the Worker's own timer runs it", async ({ request }) => {
  expect((await request.post("/api/cron/drive-copy")).status()).toBe(401);
});

test("a folder with folders in it: counted, copied, checked, handed in, and redone whole", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  const camA = await folder("CAM A", [day]);
  const camB = await folder("CAM B", [day]);
  await theirs("clip.mov", { parents: [camA], size: 700 });
  // The same name in another folder, and twice in one, as Drive allows.
  await theirs("clip.mov", { parents: [camB], size: 800 });
  await theirs("photo.jpg", { parents: [day], size: 30 });
  await theirs("photo.jpg", { parents: [day], size: 40 });
  await theirs("Shot list", { parents: [day], mimeType: DOC });
  await theirs("Old shoot", { parents: [day], mimeType: SHORTCUT, size: 0 });
  await theirs("locked.mov", { parents: [camB], canCopy: false });
  await theirs("Passport.pdf", { parents: [day], open: false });
  const taskId = await task(info, "folder");
  const id = await paste(taskId, day);

  // Looked at and counted; nothing is copied before somebody says the upload is finished.
  await minute(request);
  expect(await link(id)).toMatchObject({
    state: "ready",
    files_total: 7,
    files_refused: 2,
    not_open: 1,
  });
  expect((await google()).copied).toEqual([]);
  await expect(markDone(taskId)).rejects.toThrow(/Day 1 hasn't been copied yet/);

  await tap("start", id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "partly", files_copied: 5, files_refused: 2 });
  expect(await tree(await taskFolder(taskId))).toEqual([
    "v1 - Day 1",
    "v1 - Day 1/CAM A",
    "v1 - Day 1/CAM A/clip.mov",
    "v1 - Day 1/CAM B",
    "v1 - Day 1/CAM B/clip.mov",
    "v1 - Day 1/Shot list",
    "v1 - Day 1/photo.jpg",
    "v1 - Day 1/photo.jpg",
  ]);
  expect((await items(id, "&state=eq.refused")).map((i) => [i.name, i.reason])).toEqual([
    ["Old shoot", "shortcut"],
    ["locked.mov", "copy_off"],
  ]);
  // Another run finds nothing to do, and nobody was told that it finished (owner, 22 Dec).
  await minute(request);
  expect((await google()).copied).toHaveLength(5);
  for (const email of [crew.email, admin.email, owner.email]) {
    expect(await told(email, "drive_link_needs_you", taskId)).toEqual([]);
  }

  // Handed in with the version, counted, and ticked to redo as one line.
  await markDone(taskId);
  expect(await link(id)).toMatchObject({ files_handed_in: 5 });
  expect((await told(admin.email, "task_submitted", taskId))[0]!.body).toContain("v1 · 5 files");
  await rpcAs(admin.email, admin.password, "task_review_files", {
    p_task_id: taskId,
    p_reason: "Wrong day",
    p_file_ids: [id],
  });
  const next = await paste(taskId, await theirs("right day.mov"));
  await tap("start", next);
  await minute(request);
  expect(await link(next)).toMatchObject({ state: "done", version: 2 });
  await markDone(taskId);
  await expect(async () => {
    // The task's page moves it after its first paint; the daily pass does what a page never asked for.
    await request.post("/api/cron/drive-space-check", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    const now = await tree(await taskFolder(taskId));
    expect(now.filter((path) => !path.includes("/"))).toEqual([
      "Earlier versions",
      "v2 - right day.mov",
    ]);
    expect(now).toContain("Earlier versions/v1 - Day 1/CAM A/clip.mov");
  }).toPass();
  expect((await google()).violations).toEqual([]);
});

test("a folder of more than a thousand files, over more than one run, each copied once", async ({
  request,
}, info) => {
  test.setTimeout(180_000);
  const big = await folder("Everything");
  await Promise.all(
    Array.from({ length: 1_050 }, (_, n) =>
      theirs(`IMG_${String(n).padStart(4, "0")}.jpg`, { parents: [big], size: 100 }),
    ),
  );
  const id = await paste(await task(info, "thousand"), big);
  await tap("start", id);
  let runs = 0;
  await expect(async () => {
    runs += 1;
    await minute(request);
    expect(await link(id)).toMatchObject({ state: "done", files_copied: 1_050 });
  }).toPass({ timeout: 150_000 });
  const { copied, files } = await google();
  expect(copied).toHaveLength(1_050);
  expect(new Set(copied).size).toBe(1_050);
  expect(files.filter((file) => !file.owner && file.name.startsWith("IMG_"))).toHaveLength(1_050);
  expect(runs).toBeGreaterThan(0);
});

test("a run that dies between the copy and its record: found by the next one, never copied twice", async ({
  request,
}, info) => {
  const taskId = await task(info, "crash");
  const day = await folder("Day 1");
  for (const name of ["1.mov", "2.mov"]) await theirs(name, { parents: [day] });
  const id = await paste(taskId, day);
  await tap("start", id);
  // The first copy is made and its answer never arrives, and the file isn't found at once either.
  await steer("copy-fault", { times: 1, drop: true });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 2 });
  expect((await google()).copied).toHaveLength(2);

  // A run that dies outright: it holds the link, has asked for a copy, and is never heard of again.
  const solo = await paste(taskId, await theirs("solo.mov", { size: 55 }));
  await tap("start", solo);
  await steer("copy-fault", { times: 99, status: 503 });
  await minute(request);
  const [item] = await serviceSelect<{ id: string; drive_id: string }>(
    `drive_link_items?link_id=eq.${solo}&select=id,drive_id`,
  );
  await serviceUpdate(`drive_link_items?id=eq.${item!.id}`, {
    state: "copying",
    next_try_at: "2026-01-01T00:00:00Z",
  });
  const target = await taskFolder(taskId);
  await steer("add", {
    id: item!.drive_id,
    name: "v1 - solo.mov",
    size: 55,
    md5: createHash("md5").update("solo.mov55").digest("hex"),
    parents: [target],
  });
  await due(solo, {
    lease_token: "11111111-1111-4111-8111-111111111111",
    lease_until: "2026-01-01T00:00:00Z",
  });
  await minute(request);
  expect(await link(solo)).toMatchObject({ state: "done", files_copied: 1 });
  expect((await tree(target)).filter((path) => path.includes("solo"))).toHaveLength(1);
});

test("a private link: asked once, looked at daily, and copied when it opens, whatever became of the task", async ({
  request,
}, info) => {
  const closed = await folder("Aarav wedding", [], { open: false });
  await theirs("vows.mov", { parents: [closed] });
  const [waiting, approved] = [await task(info, "private"), await task(info, "private done")];
  const ids = [await paste(waiting, closed), await paste(approved, closed)];
  for (const id of ids) await tap("start", id);
  await minute(request);
  expect(await link(ids[0]!)).toMatchObject({ state: "private" });
  const [notice, ...more] = await told(crew.email, "drive_link_needs_you", waiting);
  expect(more).toEqual([]);
  expect(notice!.body).toContain("isn't open");
  expect(JSON.stringify(notice)).not.toContain("Aarav");

  // It never holds Mark done. One task goes on without it and is sent back; the other is approved.
  await markDone(waiting);
  await markDone(approved);
  await rpcAs(admin.email, admin.password, "task_review", {
    task_id: waiting,
    decision: "rejected",
    reason: "Where is the footage?",
  });
  await rpcAs(admin.email, admin.password, "task_review", {
    task_id: approved,
    decision: "approved",
  });

  // Day 3: its owner opened it.
  await steer("change", { id: closed, open: true });
  for (const id of ids) await due(id);
  await minute(request);
  expect(await link(ids[0]!)).toMatchObject({ state: "done", version: 2, files_copied: 1 });
  expect(await link(ids[1]!)).toMatchObject({ state: "done", version: 1, files_copied: 1 });
  // Files that came after the hand-in: the reviewers are told, once.
  expect(await told(admin.email, "drive_link_late", approved)).toHaveLength(1);
  expect(await told(admin.email, "drive_link_late", waiting)).toEqual([]);
});

test("a folder opened a moment ago: a short first list is counted again at Copy it, one that shows nothing looks again by itself", async ({
  request,
}, info) => {
  // Google shows a stranger the folder at once and what is in it a little later.
  const short = await folder("Day 1");
  for (const name of ["a.mov", "b.mov", "c.mov"]) await theirs(name, { parents: [short] });
  await steer("lag", { id: short, looks: 1, shows: 1 });
  const first = await paste(await task(info, "short list"), short);
  await minute(request);
  expect(await link(first)).toMatchObject({ state: "ready", files_total: 1 });
  await tap("start", first);
  await minute(request);
  expect(await link(first)).toMatchObject({ state: "done", files_total: 3, files_copied: 3 });

  // Longer than one look goes on asking: nobody sees anything in it yet, or only the studio's account does.
  for (const [name, everyone, waits] of [
    ["Day 2", true, { state: "failed", problem: "empty" }],
    ["Day 3", false, { state: "private", problem: null }],
  ] as const) {
    const late = await folder(name);
    await theirs("d.mov", { parents: [late] });
    await steer("lag", { id: late, looks: 4, shows: 0, everyone });
    const taskId = await task(info, `nothing seen ${name}`);
    const id = await paste(taskId, late);
    await tap("start", id);
    await minute(request);
    const now = await link(id);
    expect(now).toMatchObject(waits);
    expect(Date.parse(now.next_at!) - systemClock().getTime()).toBeLessThanOrEqual(60_000);
    // Nobody hears that it is empty, or closed.
    expect(await told(crew.email, "drive_link_needs_you", taskId)).toEqual([]);
    // A minute later, with nobody's tap.
    await due(id);
    await minute(request);
    expect(await link(id)).toMatchObject({ state: "done", problem: null, files_copied: 1 });
    expect(await told(crew.email, "drive_link_needs_you", taskId)).toEqual([]);
  }
});

test("a folder only strangers are listed: what they see is copied, and copying off is said by the copy itself", async ({
  request,
}, info) => {
  // Google tells a stranger that they may copy nothing (it answers for whoever asks), and lists nothing to an account
  // that never opened the folder. Neither is the owner's "no".
  const day = await folder("Day 1");
  for (const name of ["a.jpg", "b.jpg", "c.png"])
    await theirs(name, { parents: [day], listed: false });
  const first = await paste(await task(info, "not listed"), day);
  await minute(request);
  expect(await link(first)).toMatchObject({ state: "ready", files_total: 3, files_refused: 0 });
  await tap("start", first);
  await minute(request);
  expect(await link(first)).toMatchObject({ state: "done", files_copied: 3, files_refused: 0 });

  const mixed = await folder("Day 2");
  await theirs("open.jpg", { parents: [mixed], listed: false });
  await theirs("locked.jpg", { parents: [mixed], listed: false, canCopy: false });
  const second = await paste(await task(info, "not listed, one locked"), mixed);
  await tap("start", second);
  await minute(request);
  expect(await link(second)).toMatchObject({ state: "partly", files_copied: 1, files_refused: 1 });
  expect(await items(second)).toMatchObject([
    { name: "locked.jpg", state: "refused", reason: "copy_off" },
    { name: "open.jpg", state: "checked", reason: null },
  ]);
});

test("a big clip still on its way when the folder was copied comes in with the second look", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  await theirs("small.mov", { parents: [day] });
  const taskId = await task(info, "late clip");
  const id = await paste(taskId, day);
  await tap("start", id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 1 });

  await theirs("90 GB.mov", { parents: [day], size: 90_000_000_000 });
  await minute(request);
  expect((await google()).copied).toHaveLength(1);
  // Three hours later the source is listed again: only what is new is copied.
  await due(id, { relist_at: "2026-01-01T00:00:00Z" });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 2 });
  expect((await google()).copied.sort()).toEqual(["90 GB.mov", "small.mov"]);
});

test("a file replaced at its source is copied as it is now, and copied again when it changes later; the older copy says what it is", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  const clip = await theirs("edit.mov", { parents: [day], size: 500 });
  const id = await paste(await task(info, "replaced"), day);
  await tap("start", id);
  await noMoreToday();
  await minute(request);
  // Counted and waiting; its owner uploads a new version over it, under the same id.
  await steer("change", {
    id: clip,
    size: 900,
    md5: "e".repeat(32),
    modifiedTime: systemClock().toISOString(),
  });
  await nextDay(id);
  await minute(request);
  // The copy is the original as it is by now, so it is right.
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 1, bytes_copied: 900 });

  // Replaced again after it was copied: the second look sees it.
  await steer("change", { id: clip, size: 950, md5: "f".repeat(32) });
  await due(id, { relist_at: "2026-01-01T00:00:00Z" });
  await minute(request);
  const top = (await link(id)).drive_id!;
  expect(await tree(top)).toEqual(["edit (older copy).mov", "edit.mov"]);
  const now = (await google()).files.find(
    (file) => file.parents.includes(top) && file.name === "edit.mov",
  );
  expect(now!.size).toBe(950);
});

test("closed halfway: what was copied stays and is handed in, and the rest comes when it opens again", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  for (const name of ["1.mov", "2.mov", "3.mov"]) await theirs(name, { parents: [day] });
  const taskId = await task(info, "halfway");
  const id = await paste(taskId, day);
  await tap("start", id);
  // One of the three was opened too often today, says Google. Its owner closes the folder in the hour after.
  await steer("copy-fault", { times: 1, status: 403, reason: "downloadQuotaExceeded" });
  await minute(request);
  expect(await link(id)).toMatchObject({ problem: "busy", files_copied: 2 });
  await steer("change", { id: day, open: false });
  await due(id, { moved_at: "2026-01-01T00:00:00Z" });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "private", files_copied: 2 });

  await markDone(taskId);
  expect(await link(id)).toMatchObject({ files_handed_in: 2 });
  await steer("change", { id: day, open: true });
  await serviceUpdate(`drive_link_items?link_id=eq.${id}&state=eq.waiting`, {
    next_try_at: "2026-01-01T00:00:00Z",
  });
  await due(id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 3, files_handed_in: 2 });
  expect(await told(admin.email, "drive_link_late", taskId)).toHaveLength(1);
});

test("closed after everything was in: it stays in, and nobody is asked for anything", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  for (const name of ["1.mov", "2.mov"]) await theirs(name, { parents: [day] });
  const taskId = await task(info, "closed later");
  const id = await paste(taskId, day);
  await tap("start", id);
  await minute(request);
  await theirs("3.mov", { parents: [day] });
  await steer("change", { id: day, open: false });
  await due(id, { relist_at: "2026-01-01T00:00:00Z" });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 2 });
  expect(await told(crew.email, "drive_link_needs_you", taskId)).toEqual([]);
});

test("Google's daily limit: everyone is told once, an hour of it counts as the day's, and it goes on by itself", async ({
  request,
}, info) => {
  test.setTimeout(120_000);
  const taskId = await task(info, "limit");
  const id = await paste(taskId, await theirs("clip.mov"));
  await tap("start", id);
  await noMoreToday();
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "copying", problem: "daily_limit" });
  expect(await told(crew.email, "drive_link_paused", taskId)).toHaveLength(1);
  expect(await told(admin.email, "drive_link_paused", taskId)).toHaveLength(1);
  // Nothing is asked of Google while it rests.
  const asked = (await minute(request)).copied;
  expect(asked).toBe(0);

  await nextDay(id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", problem: null });
  const [account] = await serviceSelect<Record<string, unknown>>(
    "drive_account?select=copy_paused_until,copy_refused_since",
  );
  expect(account).toEqual({ copy_paused_until: null, copy_refused_since: null });
});

test("no room in the studio's Drive: refused as soon as it is counted, the Owner is told, makes room and tries again", async ({
  request,
}, info) => {
  const taskId = await task(info, "room");
  const id = await paste(taskId, await theirs("huge.mov", { size: 100_000_000_000 }));
  // Google's own count, read again before copying: 1.75 TB of 2 TB, and a tenth stays free.
  await fakeGoogle("used/1750000000000");
  await serviceUpdate("drive_account?org_id=not.is.null", {
    quota_checked_at: "2026-01-01T00:00:00Z",
  });
  // Nobody has said "copy it" yet.
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "failed", problem: "no_room" });
  expect(await told(owner.email, "drive_link_no_room", taskId)).toHaveLength(1);

  // The Owner makes room and tries again a moment later: the count from before isn't believed.
  await fakeGoogle("used/1000000000000");
  await rpcAs(owner.email, owner.password, "drive_link_retry", { p_link_id: id });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "ready", problem: null });
  expect((await google()).copied).toEqual([]);
  await tap("start", id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done" });
});

test("Drive waits to be reconnected in the middle: nothing is lost, Mark done isn't held, and it goes on after", async ({
  request,
}, info) => {
  const taskId = await task(info, "reconnect");
  const id = await paste(taskId, await theirs("clip.mov"));
  await tap("start", id);
  await serviceUpdate("drive_account?org_id=not.is.null", { state: "needs_reconnect" });
  expect(await minute(request)).toMatchObject({ on: true, links: 0 });
  expect(await link(id)).toMatchObject({ state: "checking", lease_token: null });
  const read = await rpcAs<{ copying: string | null; drive: string }>(
    crew.email,
    crew.password,
    "handin_versions",
    { p_task_id: taskId },
  );
  expect(read).toMatchObject({ copying: null, drive: "needs_reconnect" });
  await serviceUpdate("drive_account?org_id=not.is.null", { state: "connected" });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done" });
});

test("Leave out puts the one copied folder in Drive's trash, Put back brings it out; the source is never touched", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  await theirs("1.mov", { parents: [day] });
  const taskId = await task(info, "leave out");
  const id = await paste(taskId, day);
  await tap("start", id);
  await minute(request);
  const target = await taskFolder(taskId);
  await tap("left_out", id);
  await minute(request);
  expect(await tree(target)).toEqual([]);
  // Pasted again after a Leave out, it is copied again, under a name of its own.
  await tap("put_back", id);
  await minute(request);
  expect(await tree(target)).toEqual(["v1 - Day 1", "v1 - Day 1/1.mov"]);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 1 });

  // The person who left it out pastes it again: beside the first, which stays in the trash.
  await tap("left_out", id);
  await minute(request);
  const again = await paste(taskId, day);
  await tap("start", again);
  await minute(request);
  expect(await link(again)).toMatchObject({ state: "done", drive_name: "v1 - Day 1 (2)" });
  const source = (await google()).files.filter((file) => file.owner === "other");
  expect(source).toHaveLength(2);
  expect(source.every((file) => !file.trashed)).toBe(true);
});

test("a handed-in copy removed in Drive is said to be, and comes back when it is brought back", async ({
  request,
}, info) => {
  const taskId = await task(info, "removed in Drive");
  const id = await paste(taskId, await theirs("clip.mov"));
  await tap("start", id);
  await minute(request);
  await markDone(taskId);
  const copyId = (await link(id)).drive_id!;
  const daily = async () => {
    await due(id, { drive_checked_at: null, next_at: null });
    const response = await request.post("/api/cron/drive-space-check", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(response.ok()).toBe(true);
    const read = await rpcAs<{ versions: { drive_links: { missing: boolean }[] }[] }>(
      admin.email,
      admin.password,
      "handin_versions",
      { p_task_id: taskId },
    );
    return read.versions[0]!.drive_links[0]!.missing;
  };
  expect(await daily()).toBe(false);
  await steer("change", { id: copyId, trashed: true });
  expect(await daily()).toBe(true);
  await steer("change", { id: copyId, trashed: false });
  expect(await daily()).toBe(false);
});

test("a stalled upload left out never takes the same clip, copied from a pasted link, with it", async ({
  request,
}, info) => {
  const taskId = await task(info, "same clip");
  const id = await paste(taskId, await theirs("clip.mov", { size: 77 }));
  await tap("start", id);
  await minute(request);
  const target = await taskFolder(taskId);
  const [copy] = (await google()).files.filter((file) => file.parents.includes(target));
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  // An upload of the same clip whose session Google has forgotten, by the very name of the copy.
  const upload = await serviceInsert<{ id: string }>("handin_files", {
    org_id: org!.id,
    task_id: taskId,
    version: 1,
    added_by: await memberIdOf(crew.email),
    name: "clip.mov",
    size_bytes: 77,
    state: "left_out",
    account_sub: ACCOUNT,
    drive_parent_id: target,
    drive_name: "v1 - clip.mov",
    left_out_at: systemClock().toISOString(),
    left_out_by: await memberIdOf(crew.email),
  });
  const refused = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/handin_left_out_finished`,
    {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_SECRET_KEY!,
        authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_file_id: upload.id, p_drive_file_id: copy!.id }),
    },
  );
  expect(refused.ok).toBe(false);
  expect(await tree(target)).toEqual(["v1 - clip.mov"]);
});

test("cancelling the task stops the copy and keeps what was copied", async ({ request }, info) => {
  const day = await folder("Day 1");
  await theirs("1.mov", { parents: [day] });
  const taskId = await task(info, "cancel");
  const id = await paste(taskId, day);
  await tap("start", id);
  await minute(request);
  const second = await paste(taskId, await theirs("2.mov"));
  await tap("start", second);
  await rpcAs(owner.email, owner.password, "task_cancel", {
    task_id: taskId,
    reason: "Not needed",
  });
  expect((await minute(request)).copied).toBe(0);
  expect(await link(second)).toMatchObject({ state: "stopped", files_copied: 0 });
  expect(await tree(await taskFolder(taskId))).toEqual(["v1 - Day 1", "v1 - Day 1/1.mov"]);
});

test("the studio's folder deleted while files go into it: it says so, and Try again starts over there", async ({
  request,
}, info) => {
  const day = await folder("Day 1");
  await theirs("1.mov", { parents: [day] });
  const taskId = await task(info, "removed");
  const id = await paste(taskId, day);
  await tap("start", id);
  await minute(request);
  await theirs("2.mov", { parents: [day] });
  await fakeGoogle(`remove/${(await link(id)).drive_id}`);
  await due(id, { relist_at: "2026-01-01T00:00:00Z" });
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "failed", problem: "folder_removed" });
  await tap("retry", id);
  await minute(request);
  expect(await link(id)).toMatchObject({ state: "done", files_copied: 2 });
  expect(await tree(await taskFolder(taskId))).toEqual([
    "v1 - Day 1",
    "v1 - Day 1/1.mov",
    "v1 - Day 1/2.mov",
  ]);
});

test("several links at once share the places: a small one is in while a big one is still copying", async ({
  request,
}, info) => {
  const big = await folder("Big");
  await Promise.all(Array.from({ length: 60 }, (_, n) => theirs(`${n}.jpg`, { parents: [big] })));
  const [first, second] = [await task(info, "big"), await task(info, "small")];
  const ids = [
    await paste(first, big),
    await paste(second, await theirs("one.mov")),
    await paste(second, await theirs("two.mov")),
  ];
  for (const id of ids) await tap("start", id);
  // The big link's copies wait for the small files. Did the small ones wait for the big link, neither would move:
  // the pretend Google gives up after ten seconds, and the big link's come first.
  await steer("first", ["v1 - one.mov", "v1 - two.mov"]);
  const report = await minute(request);
  expect(report).toMatchObject({ copied: 62, held: 0 });
  const { copied } = await google();
  expect(copied.slice(0, 2).sort()).toEqual(["v1 - one.mov", "v1 - two.mov"]);
});
