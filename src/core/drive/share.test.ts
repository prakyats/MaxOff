import { describe, expect, it } from "vitest";

import { DriveApiError, type Fetch, shareWithLink } from "./google";

type Call = { url: string; method: string; body: string | null };

function fakeDrive(existing: Array<{ type: string; role: string }>, failCreate = false) {
  const calls: Call[] = [];
  const fetch: Fetch = async (input, init) => {
    const call = {
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : null,
    };
    calls.push(call);
    if (call.method === "POST") {
      if (failCreate) return Response.json({ error: { message: "no" } }, { status: 403 });
      return Response.json({ id: "perm-1" });
    }
    return Response.json({ permissions: existing });
  };
  return { fetch, calls };
}

/** Owner, 10 Dec 2026: a task folder opens with its link, for the task's Admins. */
describe("sharing a task folder with its link", () => {
  it("asks first, then adds anyone-with-the-link as a reader, not findable by search", async () => {
    const drive = fakeDrive([{ type: "user", role: "owner" }]);
    await shareWithLink(drive.fetch, "token-1", "task-folder");
    expect(drive.calls.map((call) => call.method)).toEqual(["GET", "POST"]);
    expect(drive.calls[0]?.url).toContain("/files/task-folder/permissions");
    expect(JSON.parse(drive.calls[1]?.body ?? "{}")).toEqual({
      type: "anyone",
      role: "reader",
      allowFileDiscovery: false,
    });
  });

  it("a folder already shared with its link is left as it is (asked once, never twice)", async () => {
    const drive = fakeDrive([{ type: "anyone", role: "reader" }]);
    await shareWithLink(drive.fetch, "token-1", "task-folder");
    expect(drive.calls.map((call) => call.method)).toEqual(["GET"]);
  });

  it("Google's refusal is thrown for the caller to report (the upload carries on)", async () => {
    const drive = fakeDrive([], true);
    await expect(shareWithLink(drive.fetch, "token-1", "task-folder")).rejects.toBeInstanceOf(
      DriveApiError,
    );
  });
});
