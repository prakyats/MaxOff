// Page inventory: the rows of files on tasks: added on the task, sent by an upload link, handed in,
// sent back to be redone, left out, damaged, removed in Drive. The studio's Drive is "connected" with a
// placeholder and every file was "looked for in Drive" a moment ago, so nothing asks Google anything.
// **Local stack only.**
import { clockOf, istDay } from "./stack.mjs";

/** @typedef {import("./stack.mjs").Row} Row */
/** @typedef {import("./stack.mjs").Person} Person */
/** @typedef {import("./studio.mjs").Studio} Studio */

const ACCOUNT = "inventory-account";

/**
 * @param {Studio} studio
 * @param {{
 *   task: (key: string, title: string, options: { by?: Person, day?: number, people?: (string | undefined)[], approver?: string | null | undefined, more?: Row }) => Promise<string | undefined>,
 *   note: (id: string | undefined, who?: Person) => Promise<unknown>,
 *   missed: (what: string) => (error: Error) => null,
 * }} makers
 */
export async function makeFiles(studio, { task, note, missed }) {
  const { db, orgId, ids } = studio;
  const { owner, admin, staff } = studio.people;
  const { iso, ago } = clockOf(istDay());
  const later = new Date(Date.parse(iso(0)) + 86_400_000).toISOString();
  // "Looks finished" and "Stuck" count minutes from these: long past in every reading.
  const old = { created_at: iso(-90), updated_at: iso(-80) };
  // An upload is "Stuck" a quarter of an hour after the last of these: kept inside today, it would still be
  // moving just after midnight.
  const stopped = { session_opened_at: ago(60), last_moved_at: ago(40), updated_at: ago(80) };
  await db.insert("drive_account", {
    org_id: orgId,
    google_email: "studio-drive@example.com",
    google_sub: ACCOUNT,
    refresh_token_encrypted: "v1.placeholder.placeholder",
    state: "connected",
    connected_by: ids.owner,
    connected_at: iso(-600),
    quota_total_bytes: 2_000_000_000_000,
    quota_used_bytes: 1_300_000_000_000,
    quota_checked_at: later,
  });

  /** A file as it stands on a task, "looked for" a moment ago. */
  const file = (/** @type {string | undefined} */ taskId, /** @type {Row} */ row) =>
    db.insert("handin_files", {
      org_id: orgId,
      task_id: taskId,
      version: 1,
      added_by: ids.staff,
      relative_path: "",
      account_sub: ACCOUNT,
      drive_checked_at: later,
      ...old,
      ...row,
    });
  let drive = 0;
  const inDrive = (
    /** @type {string} */ name,
    /** @type {number} */ size,
    /** @type {Row} */ more = {},
  ) => {
    drive += 1;
    return {
      name,
      size_bytes: size,
      state: "done",
      drive_parent_id: "inventory-folder",
      drive_file_id: `inventory-${orgId.slice(0, 8)}-${drive}`,
      done_at: iso(-80),
      check_kind: "md5",
      ...more,
    };
  };
  const folder = (/** @type {string | undefined} */ taskId, version = 1) =>
    db.insert("handin_folders", {
      org_id: orgId,
      task_id: taskId,
      version,
      account_sub: ACCOUNT,
      relative_path: "",
      drive_folder_id: `inventory-folder-${taskId}-${version}`,
    });
  /**
   * Three senders: one on the task, one with every kind of trouble, one who said "I'm done". All of it more
   * than an hour ago: a page says "50 min ago" first and the time from then on, and two readings must agree.
   */
  const senders = async (
    /** @type {string | undefined} */ taskId,
    /** @type {string} */ linkId,
  ) => {
    const base = { org_id: orgId, link_id: linkId, task_id: taskId };
    const sender = async (/** @type {string} */ name, /** @type {Row} */ more) =>
      (
        await db.insert("upload_uploaders", {
          ...base,
          name,
          name_key: name.toLowerCase(),
          folder_name: name,
          ip: "203.0.113.7",
          first_file_at: iso(-110),
          ...more,
        })
      ).id;
    const sam = await sender("Sam", {
      on_task: true,
      matched_member_id: ids.staff,
      last_activity_at: iso(-75),
    });
    const alex = await sender("Alex", {
      device_label: "phone · Android",
      last_activity_at: iso(-70),
      declared_files: 6,
      declared_at: iso(-100),
    });
    const jordan = await sender("Jordan", {
      said_done_at: iso(-75),
      last_activity_at: iso(-75),
      hidden_skipped: 2,
    });
    const sent = (/** @type {string} */ who, /** @type {Row} */ row) =>
      db.insert("upload_files", {
        ...base,
        uploader_id: who,
        account_sub: ACCOUNT,
        drive_checked_at: later,
        ...old,
        ...row,
      });
    await sent(sam, inDrive("IMG_0419.MOV", 720_000_000));
    await sent(alex, inDrive("VID_01.mp4", 2_100_000_000));
    await sent(
      alex,
      inDrive("VID_02.mp4", 1_800_000_000, {
        state: "missing_in_drive",
        missing_seen_at: iso(-20),
      }),
    );
    await sent(alex, {
      name: "VID_05.mp4",
      size_bytes: 1_400_000_000,
      state: "uploading",
      session_uri_encrypted: "v1.placeholder.placeholder",
      ...stopped,
      created_at: ago(90),
      bytes_at_google: 500_000_000,
    });
    await sent(alex, {
      name: "VID_06.mp4",
      size_bytes: 900_000_000,
      state: "failed",
      failed_reason: "gave_up",
      bytes_reported: 40_000_000,
    });
    await sent(alex, inDrive("clip_final.mp4.exe", 312_000));
    await sent(jordan, inDrive("A001_C001.MP4", 3_200_000_000));
  };
  const link = async (/** @type {string | undefined} */ taskId) =>
    String(await db.rpc(admin, "upload_link_create", { p_task_id: taskId }));
  const begin = async (/** @type {string | undefined} */ taskId) => {
    await note(taskId);
    await db.rpc(staff, "task_start", { task_id: taskId });
  };

  // Work going on: every state a file can have, and an upload link in use.
  await task("taskFiles", "Collect the lamp footage", {
    people: [ids.staff, ids.helper],
    more: { client_id: ids.client },
  });
  await begin(ids.taskFiles);
  await folder(ids.taskFiles);
  await file(ids.taskFiles, inDrive("C0041.MP4", 1_900_000_000));
  await file(ids.taskFiles, inDrive("C0042.MP4", 1_100_000_000, { added_by: ids.helper }));
  await file(ids.taskFiles, inDrive("photo2.jpg", 3_200_000, { relative_path: "Stills" }));
  await file(ids.taskFiles, inDrive("photo10.jpg", 3_100_000, { relative_path: "Stills" }));
  await file(ids.taskFiles, inDrive("setup.zip", 9_100_000));
  await file(
    ids.taskFiles,
    inDrive("old cut.mp4", 88_000_000, { state: "missing_in_drive", missing_seen_at: iso(-20) }),
  );
  await file(ids.taskFiles, {
    name: "C0043.MP4",
    size_bytes: 700_000_000,
    state: "failed",
    failed_reason: "damaged",
    bytes_reported: 0,
  });
  await file(ids.taskFiles, {
    name: "C0044.MP4",
    size_bytes: 990_000_000,
    state: "uploading",
    session_uri_encrypted: "v1.placeholder.placeholder",
    ...stopped,
    bytes_at_google: 200_000_000,
  });
  await file(ids.taskFiles, {
    name: "wrong take.mp4",
    size_bytes: 120_000_000,
    state: "left_out",
    left_out_at: iso(-25),
    left_out_by: ids.staff,
    trashed_at: iso(-25),
    drive_file_id: `inventory-${orgId.slice(0, 8)}-left-out`,
  });
  await senders(ids.taskFiles, await link(ids.taskFiles));

  // Handed in with files, the link ended by Mark done.
  await task("taskFilesIn", "Edit the lamp interview", { day: 1 });
  await begin(ids.taskFilesIn);
  await folder(ids.taskFilesIn);
  for (const [name, size] of /** @type {const} */ ([
    ["interview v1.mp4", 640_000_000],
    ["thumbnail.png", 2_300_000],
  ]))
    await file(ids.taskFilesIn, inDrive(name, size));
  const handed = await link(ids.taskFilesIn).catch(missed("link on a task handed in"));
  if (handed) {
    const sender = await db.insert("upload_uploaders", {
      org_id: orgId,
      link_id: handed,
      task_id: ids.taskFilesIn,
      name: "Priya",
      name_key: "priya",
      folder_name: "Priya",
      said_done_at: iso(-75),
      first_file_at: iso(-110),
      last_activity_at: iso(-75),
    });
    await db.insert("upload_files", {
      org_id: orgId,
      link_id: handed,
      task_id: ids.taskFilesIn,
      uploader_id: sender.id,
      account_sub: ACCOUNT,
      drive_checked_at: later,
      ...old,
      ...inDrive("room tone.wav", 41_000_000),
    });
  }
  await db
    .rpc(staff, "task_submit_done", {
      task_id: ids.taskFilesIn,
      note: "The cut and its thumbnail.",
    })
    .catch(missed("hand-in with files"));

  // Sent back with one file to redo; the second version has its first file.
  await task("taskFilesBack", "Grade the lamp stills", { day: -1 });
  await begin(ids.taskFilesBack);
  await folder(ids.taskFilesBack);
  const first = await file(ids.taskFilesBack, inDrive("still 1.jpg", 4_200_000));
  await file(ids.taskFilesBack, inDrive("still 2.jpg", 4_100_000));
  await db
    .rpc(staff, "task_submit_done", {
      task_id: ids.taskFilesBack,
      note: "Both stills.",
      late_reason: "The power went out",
    })
    .then(() =>
      db.rpc(admin, "task_review_files", {
        p_task_id: ids.taskFilesBack,
        p_reason: "The first one is too warm",
        p_file_ids: [first.id],
      }),
    )
    .then(() => folder(ids.taskFilesBack, 2))
    .then(() => file(ids.taskFilesBack, inDrive("still 1.jpg", 4_300_000, { version: 2 })))
    .catch(missed("files sent back"));

  // A link nobody used, stopped again.
  await task("taskLinkStopped", "Ask the lamp maker for photos", {});
  await link(ids.taskLinkStopped)
    .then((id) => db.rpc(admin, "upload_link_stop", { p_link_id: id }))
    .catch(missed("stopped link"));

  // The Crew member helps, somebody else marks it done; the Admin may only look.
  await task("taskLook", "Plan the lamp exhibition", {
    by: owner,
    people: [ids.helper, ids.staff],
    approver: ids.adminTwo,
    more: { client_id: ids.client },
  });
  await note(ids.taskLook);
  await file(ids.taskLook, inDrive("floor plan.pdf", 1_400_000, { added_by: ids.helper }));
}
