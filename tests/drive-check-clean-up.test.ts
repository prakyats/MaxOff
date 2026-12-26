import { describe, expect, it, vi } from "vitest";

import { cleanUp } from "../scripts/staging/check-clean-up";

/** The staging check works in somebody's real Drive: what it does last is held here, against a Google that fails. */
const MADE = { folder: "the-check-folder", open: "the-open-folder" };
type Fault = (call: string) => Response | "hangs" | null;

function google(fault: Fault = () => null) {
  const calls: string[] = [];
  const drive = { shared: true, trashed: false };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace("/drive/v3/files/", "");
    const call = `${init?.method ?? "GET"} ${path}`;
    calls.push(call);
    const wrong = fault(call);
    if (wrong === "hangs")
      return new Promise<Response>((_, no) =>
        init!.signal!.addEventListener("abort", () => no(init!.signal!.reason as Error)),
      );
    if (wrong) return wrong;
    if (call === "GET the-open-folder/permissions")
      return Response.json({
        permissions: [
          { id: "me", type: "user" },
          ...(drive.shared ? [{ id: "anyoneWithLink", type: "anyone" }] : []),
        ],
      });
    if (call === "DELETE the-open-folder/permissions/anyoneWithLink") drive.shared = false;
    else if (call === "PATCH the-check-folder") drive.trashed = true;
    else throw new Error(`Never to be called: ${call}`);
    return Response.json({});
  }) as typeof fetch;
  const clean = (made: Parameters<typeof cleanUp>[1] = MADE) =>
    cleanUp({ fetchImpl, token: "token", wait: async () => undefined }, made).then(
      () => null,
      (error: Error) => error.message,
    );
  return { calls, drive, clean };
}
const down = () =>
  Response.json(
    { error: { message: "No access to the-open-folder", errors: [{ reason: "backendError" }] } },
    { status: 500 },
  );
const isClosing = (call: string) => call.includes("permissions");

describe("what the staging check leaves behind", () => {
  it("nothing: the open folder is closed, then its one folder goes to the trash, and no other call is made", async () => {
    const { calls, drive, clean } = google();
    expect(await clean()).toBeNull();
    expect(drive).toEqual({ shared: false, trashed: true });
    expect(calls).toEqual([
      "GET the-open-folder/permissions",
      "DELETE the-open-folder/permissions/anyoneWithLink",
      "PATCH the-check-folder",
    ]);
  });

  it("nothing was open yet: the trash alone", async () => {
    const { calls, clean } = google();
    expect(await clean({ folder: MADE.folder })).toBeNull();
    expect(calls).toEqual(["PATCH the-check-folder"]);
  });

  it("one bad answer to each call is tried again", async () => {
    const seen = new Set<string>();
    const { drive, clean } = google((call) => (seen.has(call) ? null : (seen.add(call), down())));
    expect(await clean()).toBeNull();
    expect(drive).toEqual({ shared: false, trashed: true });
  });

  it("the closing fails for good: the trash is asked for all the same, and it is said", async () => {
    const { drive, clean } = google((call) => (isClosing(call) ? down() : null));
    const said = await clean();
    expect(drive).toEqual({ shared: true, trashed: true });
    expect(said).toContain("The test folder stays open to anyone with its link");
    expect(said).not.toContain("isn't in the trash");
  });

  it("both fail: one message says both and what to do, and no id", async () => {
    const said = await google(down).clean();
    expect(said).toContain(
      "stays open to anyone with its link: Google answered 500 (backendError).",
    );
    expect(said).toContain("isn't in the trash: Google answered 500 (backendError).");
    expect(said).toContain("by hand");
    expect(said).not.toMatch(/the-open|the-check-folder/);
  });

  it("no answer at all doesn't use up the time of the next call", async () => {
    // Its 25 seconds, in a moment.
    const limit = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const soon = new AbortController();
      setTimeout(() => soon.abort(new DOMException("", "TimeoutError")), 5);
      return soon.signal;
    });
    const { drive, clean } = google((call) => (isClosing(call) ? "hangs" : null));
    expect(await clean()).toContain("stays open");
    expect(limit).toHaveBeenCalledWith(25_000);
    limit.mockRestore();
    expect(drive.trashed).toBe(true);
  });

  it("what isn't there any more is done", async () => {
    const { clean } = google(() => Response.json({ error: { message: "" } }, { status: 404 }));
    expect(await clean()).toBeNull();
  });
});
