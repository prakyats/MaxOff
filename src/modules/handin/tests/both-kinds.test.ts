import { beforeEach, describe, expect, it, vi } from "vitest";

import type * as UploadSession from "@/core/drive/upload-session";

/**
 * v5.5: a version holds the files added on the task and those that came by its upload link. The two
 * Drive steps a version has take both: "Removed in Drive", and the move of redone files into
 * "Earlier versions", where one that came by link carries its sender's name.
 */
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const driveFilesSeen = vi.fn();
const driveMoveToEarlier = vi.fn();
vi.mock("@/core/drive/upload-session", async (original) => ({
  ...(await original<typeof UploadSession>()),
  driveFilesSeen: (...args: unknown[]) => driveFilesSeen(...args) as unknown,
  driveMoveToEarlier: (...args: unknown[]) => driveMoveToEarlier(...args) as unknown,
}));

let asked: [string, Record<string, unknown>][];
let answers: Record<string, unknown>;
/** What each table's list read answers. */
let tables: Record<string, unknown>;

const client = {
  async rpc(name: string, args: Record<string, unknown> = {}) {
    asked.push([name, args]);
    const answer = answers[name];
    return {
      data: typeof answer === "function" ? (answer(args) as unknown) : (answer ?? null),
      error: null,
    };
  },
  from(table: string) {
    const result = { data: tables[table] ?? null, error: null };
    const chain = {
      select: () => chain,
      eq: () => chain,
      not: async () => result,
      single: async () => result,
      maybeSingle: async () => result,
    };
    return chain;
  },
};
vi.mock("@/core/db/server", () => ({ createServerSupabase: async () => client }));
vi.mock("@/core/db/service", () => ({ createServiceSupabase: () => client }));

const { checkHandinFiles, moveRedoneFiles } = await import("../data/handin");

beforeEach(() => {
  asked = [];
  answers = {};
  tables = { tasks: { org_id: "org-1" } };
  driveFilesSeen.mockReset();
  driveMoveToEarlier.mockReset();
});
const callsTo = (name: string) => asked.filter(([n]) => n === name).map(([, args]) => args);

describe('"Removed in Drive", for the card of a reviewer', () => {
  const file = (id: string, state = "done") => ({ id, state, size: 1, bytes: 1 });
  const sent = (id: string, sender_id: string, state = "done") => ({
    ...file(id, state),
    sender: sender_id,
    sender_id,
  });
  const read = (reviewer: boolean) => ({
    reviewer,
    versions: [
      { version: 2, handed_in: false, files: [file("a3")], link: { rows: [sent("s3", "sam")] } },
      {
        version: 1,
        handed_in: true,
        files: [file("a1"), file("a2", "missing_in_drive"), file("a4", "left_out")],
        link: {
          rows: [sent("s1", "sam"), sent("s2", "ana"), sent("s4", "ana", "missing_in_drive")],
        },
      },
    ],
  });
  /** Everything claimed is due, under the Drive id "d-‹its id›". */
  const due = (args: Record<string, unknown>) =>
    (args.p_file_ids as string[]).map((id) => ({ file_id: id, drive_file_id: `d-${id}` }));

  it("asks Drive once for both kinds, and records each where it belongs", async () => {
    answers = {
      handin_versions: read(true),
      handin_drive_check_claim: due,
      upload_drive_check_claim: due,
    };
    driveFilesSeen.mockResolvedValue(
      new Map([
        ["d-a1", "present"],
        ["d-a2", "trashed"],
        ["d-s1", "not_found"],
        ["d-s2", "present"],
        // Drive had no answer for s3: nothing is recorded, and it is asked again later.
      ]),
    );
    await expect(checkHandinFiles("task-1")).resolves.toBe(4);

    expect(callsTo("handin_drive_check_claim")).toEqual([{ p_file_ids: ["a1", "a2"] }]);
    expect(callsTo("upload_drive_check_claim")).toEqual([
      expect.objectContaining({ p_uploader_id: "sam", p_file_ids: ["s3", "s1"] }),
      expect.objectContaining({ p_uploader_id: "ana", p_file_ids: ["s2"] }),
    ]);
    expect(driveFilesSeen).toHaveBeenCalledTimes(1);
    expect(driveFilesSeen.mock.calls[0]![0]).toMatchObject({
      orgId: "org-1",
      driveFileIds: ["d-a1", "d-a2", "d-s3", "d-s1", "d-s2"],
    });
    expect(callsTo("handin_drive_seen")).toEqual([
      { p_file_id: "a1", p_seen: "present" },
      { p_file_id: "a2", p_seen: "trashed" },
    ]);
    expect(callsTo("upload_drive_seen")).toEqual([
      expect.objectContaining({ p_file_id: "s1", p_outcome: "not_found" }),
      expect.objectContaining({ p_file_id: "s2", p_outcome: "present" }),
    ]);
  });

  it("asks about the one top item of each pasted link that was handed in", async () => {
    answers = {
      handin_versions: {
        reviewer: true,
        versions: [
          { version: 2, handed_in: false, files: [], drive_links: [{ id: "l3", drive_id: "c-3" }] },
          {
            version: 1,
            handed_in: true,
            files: [file("a1")],
            // Left out: its copy's id isn't given.
            drive_links: [
              { id: "l1", drive_id: "c-1" },
              { id: "l2", drive_id: null },
            ],
          },
        ],
      },
      handin_drive_check_claim: due,
      drive_links_check_claim: (args: Record<string, unknown>) =>
        (args.p_link_ids as string[]).map((id) => ({ link_id: id, drive_id: "c-1" })),
    };
    driveFilesSeen.mockResolvedValue(
      new Map([
        ["d-a1", "present"],
        ["c-1", "trashed"],
      ]),
    );
    await expect(checkHandinFiles("task-1")).resolves.toBe(2);
    expect(callsTo("drive_links_check_claim")).toEqual([{ p_link_ids: ["l1"] }]);
    expect(driveFilesSeen).toHaveBeenCalledTimes(1);
    expect(callsTo("drive_link_seen")).toEqual([{ p_link_id: "l1", p_seen: "trashed" }]);
  });

  it("asks nothing when all were looked at in the last minutes, or nothing is in Drive", async () => {
    answers = {
      handin_versions: read(true),
      handin_drive_check_claim: [],
      upload_drive_check_claim: [],
    };
    await expect(checkHandinFiles("task-1")).resolves.toBe(0);
    answers = { handin_versions: { reviewer: true, versions: [] } };
    await expect(checkHandinFiles("task-1")).resolves.toBe(0);
    expect(driveFilesSeen).not.toHaveBeenCalled();
  });

  it("is refused to anyone else, before anything is claimed", async () => {
    answers = { handin_versions: read(false) };
    await expect(checkHandinFiles("task-1")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(asked.map(([name]) => name)).toEqual(["handin_versions"]);
  });
});

describe('"Earlier versions"', () => {
  const claimed = (redo_id: string, drive_name: string, name: string) => ({
    redo_id,
    file_id: `file-${redo_id}`,
    task_id: "task-1",
    account_sub: "acct-1",
    drive_file_id: `drive-${redo_id}`,
    drive_parent_id: `folder-${redo_id}`,
    drive_name,
    name,
    version: 1,
  });

  it("moves both kinds, never two under one name", async () => {
    answers = {
      handin_redo_claim: [
        claimed("r1", "v1 - clip.mp4", "clip.mp4"),
        claimed("r2", "Sam - clip.mp4", "clip.mp4"),
        claimed("r3", "Ana - sound.wav", "sound.wav"),
      ],
    };
    tables = {
      drive_folders: { org_id: "org-1", drive_folder_id: "task-folder" },
      // Moved for an earlier version: one of each kind.
      handin_redo: [
        {
          handin_files: {
            name: "old.mp4",
            drive_name: "v1 - old.mp4",
            relative_path: "",
            version: 1,
          },
          upload_files: null,
        },
        {
          handin_files: null,
          upload_files: { name: "clip.mp4", upload_uploaders: { folder_name: "Sam" } },
        },
      ],
    };
    driveMoveToEarlier.mockImplementation(
      async (input: Parameters<typeof UploadSession.driveMoveToEarlier>[0]) => {
        for (const file of input.files) await input.moved(file.key, { ok: true });
      },
    );
    await expect(moveRedoneFiles("task-1")).resolves.toBe(3);
    const [{ files }] = driveMoveToEarlier.mock.calls[0] as [{ files: unknown[] }];
    expect(files).toEqual([
      { key: "r1", driveFileId: "drive-r1", fromFolderId: "folder-r1", name: "v1 - clip.mp4" },
      { key: "r2", driveFileId: "drive-r2", fromFolderId: "folder-r2", name: "Sam - clip (2).mp4" },
      { key: "r3", driveFileId: "drive-r3", fromFolderId: "folder-r3", name: "Ana - sound.wav" },
    ]);
    expect(callsTo("handin_redo_moved")).toHaveLength(3);
  });
});
