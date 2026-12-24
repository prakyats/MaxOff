import { afterEach, describe, expect, it, vi } from "vitest";

const { readUploaderSheet, svc, driveFilesSeen, forgetFolderChecks, assertPermission } = vi.hoisted(
  () => ({
    readUploaderSheet: vi.fn(),
    svc: {
      driveCheckClaim: vi.fn(),
      uploaderOrg: vi.fn(async () => "org-1"),
      driveSeen: vi.fn(async () => "missing_in_drive"),
    },
    driveFilesSeen: vi.fn(),
    forgetFolderChecks: vi.fn(),
    assertPermission: vi.fn(async () => ({ id: "m1", role: "admin" })),
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("@/core/permissions/server", () => ({ assertPermission }));
vi.mock("@/core/drive/upload-session", () => ({ driveFilesSeen, forgetFolderChecks }));
const { captureException, flushCaptured } = vi.hoisted(() => ({
  captureException: vi.fn(() => "event-1"),
  flushCaptured: vi.fn(async () => {}),
}));
vi.mock("@/core/observability/capture", () => ({ captureException, flushCaptured }));
vi.mock("../data/links", () => ({ readUploaderSheet, readUploadCard: vi.fn() }));
vi.mock("../data/service", () => ({ serviceClient: () => ({}), uploadService: () => svc }));

import { checkUploaderFilesInDrive } from "../actions/background";

const UPLOADER = "44444444-4444-4444-8444-444444444444";
const F1 = "55555555-5555-4555-8555-555555555551";
const F2 = "55555555-5555-4555-8555-555555555552";
const OTHER = "55555555-5555-4555-8555-555555555559";
const NOW = new Date("2026-11-25T10:00:00Z");

const sheet = (state = "done") => ({
  uploader: { id: UPLOADER },
  files: [
    { id: F1, state },
    { id: F2, state: "done" },
  ],
});

afterEach(() => vi.clearAllMocks());

/** "Removed in Drive" from an open sheet (Q7; DATA-MODEL §8a). */
describe("the sheet's Drive check", () => {
  it("claims only the files on the caller's own sheet, and marks only a 404 or the bin", async () => {
    readUploaderSheet
      .mockResolvedValueOnce(sheet())
      .mockResolvedValueOnce(sheet("missing_in_drive"));
    svc.driveCheckClaim.mockResolvedValue([
      { file_id: F1, drive_file_id: "d1" },
      { file_id: F2, drive_file_id: "d2" },
    ]);
    driveFilesSeen.mockResolvedValue(
      new Map([
        ["d1", "trashed"],
        ["d2", "present"],
      ]),
    );
    const result = await checkUploaderFilesInDrive(
      { uploaderId: UPLOADER, fileIds: [F1, F2, OTHER] },
      { clock: () => NOW },
    );
    // The caller's own read is the permission and scope check, before any service call.
    expect(readUploaderSheet).toHaveBeenNthCalledWith(1, UPLOADER);
    expect(svc.driveCheckClaim).toHaveBeenCalledWith(UPLOADER, [F1, F2], NOW);
    expect(driveFilesSeen).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: "org-1", driveFileIds: ["d1", "d2"], now: NOW }),
    );
    expect(svc.driveSeen).toHaveBeenCalledTimes(1);
    expect(svc.driveSeen).toHaveBeenCalledWith(F1, "trashed", NOW);
    expect(result.files[0]?.state).toBe("missing_in_drive");
    // v4.5.1: a file gone drops this Worker's folder answers, so a file sent again remakes it.
    expect(forgetFolderChecks).toHaveBeenCalledOnce();
  });

  it("a file back from the bin is received again (review 1, N3)", async () => {
    readUploaderSheet
      .mockResolvedValueOnce(sheet("missing_in_drive"))
      .mockResolvedValueOnce(sheet("done"));
    svc.driveCheckClaim.mockResolvedValue([{ file_id: F1, drive_file_id: "d1" }]);
    driveFilesSeen.mockResolvedValue(new Map([["d1", "present"]]));
    const result = await checkUploaderFilesInDrive(
      { uploaderId: UPLOADER, fileIds: [F1] },
      { clock: () => NOW },
    );
    expect(svc.driveSeen).toHaveBeenCalledWith(F1, "present", NOW);
    expect(result.files[0]?.state).toBe("done");
  });

  it("a sheet the caller cannot read stops before any claim", async () => {
    readUploaderSheet.mockRejectedValue({ code: "P0001", message: "FORBIDDEN" });
    await expect(
      checkUploaderFilesInDrive({ uploaderId: UPLOADER, fileIds: [F1] }),
    ).rejects.toMatchObject({ message: "FORBIDDEN" });
    expect(svc.driveCheckClaim).not.toHaveBeenCalled();
  });

  it("files checked in the last 10 minutes (nothing claimed) ask Google nothing", async () => {
    readUploaderSheet.mockResolvedValue(sheet());
    svc.driveCheckClaim.mockResolvedValue([]);
    await checkUploaderFilesInDrive({ uploaderId: UPLOADER, fileIds: [F1] });
    expect(driveFilesSeen).not.toHaveBeenCalled();
  });

  it("a Drive that cannot be reached marks nothing", async () => {
    readUploaderSheet.mockResolvedValue(sheet());
    svc.driveCheckClaim.mockResolvedValue([{ file_id: F1, drive_file_id: "d1" }]);
    driveFilesSeen.mockRejectedValue(new Error("Google is down"));
    const result = await checkUploaderFilesInDrive({ uploaderId: UPLOADER, fileIds: [F1] });
    expect(svc.driveSeen).not.toHaveBeenCalled();
    expect(result.files[0]?.state).toBe("done");
  });

  it("a failure past the claim is reported with its step and answers the sheet as it was", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    readUploaderSheet.mockResolvedValueOnce(sheet());
    svc.driveCheckClaim.mockResolvedValue([{ file_id: F1, drive_file_id: "d1" }]);
    driveFilesSeen.mockResolvedValue(new Map([["d1", "missing"]]));
    svc.driveSeen.mockRejectedValueOnce(
      Object.assign(new Error("permission denied for owner@pixora.example"), { code: "42501" }),
    );
    const result = await checkUploaderFilesInDrive({ uploaderId: UPLOADER, fileIds: [F1] });
    expect(result).toEqual(sheet());
    expect(captureException).toHaveBeenCalledOnce();
    expect(flushCaptured).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "[drive-check] kept the sheet (sentry event event-1) [step seen, pg 42501]",
    );
    log.mockRestore();
  });

  it("takes at most 100 files per call; a longer list is refused, never cut silently (review 1, M3)", async () => {
    const { DRIVE_CHECK_BATCH } = await import("../domain/limits");
    const { driveCheckSchema } = await import("../domain/schemas");
    const ids = (n: number) =>
      Array.from({ length: n }, (_, i) => `55555555-5555-4555-8555-${String(i).padStart(12, "0")}`);
    expect(DRIVE_CHECK_BATCH).toBe(100);
    expect(driveCheckSchema.safeParse({ uploaderId: UPLOADER, fileIds: ids(100) }).success).toBe(
      true,
    );
    expect(driveCheckSchema.safeParse({ uploaderId: UPLOADER, fileIds: ids(501) }).success).toBe(
      false,
    );
  });
});
