import { describe, expect, it } from "vitest";

import { type DriveEnv, readDriveEnv } from "./env";
import {
  connectionView,
  outcomeLine,
  sizeWords,
  spaceView,
  stateLine,
  toDriveStatus,
} from "./status";

const TB2 = 2 * 1024 ** 4; // Google's "2 TB" plan, in bytes

describe("the Drive status in words", () => {
  it("reads drive_status(), and anything odd as not connected", () => {
    expect(toDriveStatus(null).state).toBe("disconnected");
    expect(toDriveStatus({ state: "weird" }).state).toBe("disconnected");
    const status = toDriveStatus({
      state: "connected",
      google_email: "studio@example.com",
      quota_total_bytes: String(TB2),
      quota_used_bytes: Math.round(TB2 * 0.68),
    });
    expect(status).toMatchObject({
      state: "connected",
      email: "studio@example.com",
      totalBytes: TB2,
    });
  });

  it("says the space left as Google does, with the level", () => {
    const view = spaceView(
      toDriveStatus({ quota_total_bytes: TB2, quota_used_bytes: Math.round(TB2 * 0.68) }),
    );
    expect(view).toEqual({ percent: 67, line: "655 GB free of 2 TB", level: "ok" });
    expect(
      spaceView(toDriveStatus({ quota_total_bytes: TB2, quota_used_bytes: TB2 * 0.8 }))?.level,
    ).toBe("warning");
    expect(
      spaceView(toDriveStatus({ quota_total_bytes: TB2, quota_used_bytes: TB2 * 0.95 }))?.level,
    ).toBe("urgent");
    expect(
      spaceView(toDriveStatus({ quota_total_bytes: TB2, quota_used_bytes: TB2 * 1.5 })),
    ).toMatchObject({
      percent: 100,
      line: "0 bytes free of 2 TB",
    });
    expect(spaceView(toDriveStatus({ quota_used_bytes: 5 }))).toBeNull();
  });

  it("rounds sizes to one place below 100", () => {
    expect(sizeWords(999)).toBe("999 bytes");
    expect(sizeWords(1_250_000)).toBe("1.2 MB");
    expect(sizeWords(15 * 1024 ** 3)).toBe("15 GB");
    // A free Google account's 15 GB, as the API reports it (owner's walk read "16.1 GB").
    expect(sizeWords(16_106_127_360)).toBe("15 GB");
    expect(sizeWords(150.4 * 1024 ** 3)).toBe("150 GB");
  });

  it("has a line for each state and each known outcome only", () => {
    expect(stateLine(toDriveStatus({ state: "needs_reconnect" }))).toContain("Reconnect");
    // What is saved there today, and nothing that isn't built.
    for (const state of ["connected", "disconnected"]) {
      expect(stateLine(toDriveStatus({ state }))).toMatch(
        /files handed in on tasks and sent through upload links are saved in/i,
      );
    }
    expect(outcomeLine("connected")?.tone).toBe("success");
    expect(outcomeLine("no_access")?.tone).toBe("error");
    expect(outcomeLine("<script>")).toBeNull();
    // A Reconnect with another account: which one is expected, and what else may be wrong.
    const expected = "studio@example.com";
    expect(outcomeLine("another_account", { email: expected, own: true })).toEqual({
      tone: "error",
      text: "That was another Google account, so nothing has changed. Reconnect with studio@example.com. If Google refuses it, the studio's Google app was made with a different account.",
    });
    expect(outcomeLine("another_account", { email: expected, own: false })?.text).toBe(
      "That was another Google account, so nothing has changed. Reconnect with studio@example.com, or disconnect first to use another one.",
    );
    // The own app doesn't see MaxOff's folder: what is true now, and what to do.
    expect(outcomeLine("folder_not_seen")?.tone).toBe("error");
    expect(outcomeLine("folder_not_seen")?.text).toMatch(/^Nothing has changed.*Reconnect again/);
    expect(outcomeLine(null)).toBeNull();
  });
});

describe("what Settings offers for the connection (ADR-0020)", () => {
  const main = {
    GOOGLE_OAUTH_CLIENT_ID: "main.apps.googleusercontent.com",
    GOOGLE_OAUTH_CLIENT_SECRET: "a-secret-value",
    DRIVE_TOKEN_KEY: btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i))),
  };
  const own = {
    GOOGLE_PERSONAL_CLIENT_ID: "own.apps.googleusercontent.com",
    GOOGLE_PERSONAL_CLIENT_SECRET: "its-own-secret",
  };
  const on = (values: Record<string, string>) => readDriveEnv(values) as DriveEnv & { mode: "on" };
  const view = (row: Record<string, unknown>, values: Record<string, string>) =>
    connectionView(toDriveStatus(row), on(values), (iso) => `at ${iso}`);
  const nothingNew = { notice: null, consent: null, through: null };

  it("is what it always was while only the main app is set up", () => {
    const today = (state: string) => view({ state, oauth_app: "main" }, main);
    expect(today("connected")).toEqual({ primary: null, another: true, ...nothingNew });
    expect(today("needs_reconnect")).toEqual({
      primary: "Reconnect",
      another: false,
      ...nothingNew,
    });
    expect(today("disconnected")).toEqual({
      primary: "Connect Google Drive",
      another: false,
      ...nothingNew,
    });
    // Never connected: no row, so no app.
    expect(view({ state: "disconnected" }, main)).toEqual(today("disconnected"));
  });

  it("asks a connection on the main app to reconnect once, and says what Google will ask", () => {
    const moved = view({ state: "connected", oauth_app: "main" }, { ...main, ...own });
    expect(moved).toMatchObject({ primary: "Reconnect", through: null });
    expect(moved.notice).toMatch(/^Reconnect once, with this same Google account/);
    expect(moved.consent).toMatch(/^Google will ask to let MaxOff see, edit, create and delete/);
  });

  it("once moved there is nothing to do, and it says which app", () => {
    expect(view({ state: "connected", oauth_app: "personal" }, { ...main, ...own })).toEqual({
      primary: null,
      another: false,
      notice: null,
      consent: null,
      through: "Through the studio's own Google app.",
    });
  });

  it("never offers another account once the studio's own app is set up: Google lets in only the one that made it", () => {
    for (const state of ["connected", "needs_reconnect", "disconnected"]) {
      for (const oauth_app of ["main", "personal"]) {
        expect(view({ state, oauth_app }, { ...main, ...own }).another).toBe(false);
      }
    }
  });

  it("says what Google will ask before every sign-in through the studio's own app", () => {
    for (const row of [
      { state: "disconnected" },
      { state: "disconnected", oauth_app: "personal" },
      { state: "needs_reconnect", oauth_app: "main" },
      { state: "needs_reconnect", oauth_app: "personal" },
    ]) {
      const offered = view(row, { ...main, ...own });
      expect(offered.primary).not.toBeNull();
      expect(offered.consent).not.toBeNull();
      expect(offered.notice).toBeNull();
    }
  });

  it("offers no sign-in that would fail when the settings of the connection's app are missing", () => {
    for (const state of ["connected", "needs_reconnect"]) {
      const stuck = view({ state, oauth_app: "personal" }, main);
      expect(stuck).toMatchObject({ primary: null, another: false, consent: null });
      expect(stuck.notice).toContain("are missing on this environment");
    }
    // The line above it doesn't ask for what the page can't offer.
    const lost = toDriveStatus({ state: "needs_reconnect", oauth_app: "personal" });
    expect(stateLine(lost, false)).toBe("MaxOff can no longer reach this Google account.");
    expect(stateLine(lost)).toBe(
      "MaxOff can no longer reach this Google account. Reconnect to carry on.",
    );
    // Disconnected, another account can still be connected through the main app.
    expect(view({ state: "disconnected", oauth_app: "personal" }, main).primary).toBe(
      "Connect Google Drive",
    );
  });

  it("says when Google itself ends the access, and offers the reconnect", () => {
    const row = {
      state: "connected",
      oauth_app: "personal",
      grant_ends_at: "2026-12-29T10:00:00Z",
    };
    const ending = view(row, { ...main, ...own });
    expect(ending.primary).toBe("Reconnect");
    expect(ending.notice).toBe(
      "Google ends this access on at 2026-12-29T10:00:00Z. Reconnect before then.",
    );
    // A connection that is gone already says "Needs reconnecting", not when it would have ended.
    expect(view({ ...row, state: "needs_reconnect" }, { ...main, ...own }).notice).toBeNull();
  });

  it("explains an account that can't go back to the main app", () => {
    expect(outcomeLine("other_app")).toMatchObject({ tone: "error" });
    // Read under "Not connected" as well as under "Connected".
    expect(outcomeLine("other_app")?.text).toMatch(
      /^This account was connected through .+use another account\.$/,
    );
  });
});
