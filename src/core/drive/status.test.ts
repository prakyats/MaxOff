import { describe, expect, it } from "vitest";

import { outcomeLine, sizeWords, spaceView, stateLine, toDriveStatus } from "./status";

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
    // v4.5: upload links already save files in the connected account.
    expect(stateLine(toDriveStatus({ state: "connected" }))).toMatch(
      /^Files sent through upload links are saved/,
    );
    expect(outcomeLine("connected")?.tone).toBe("success");
    expect(outcomeLine("no_access")?.tone).toBe("error");
    expect(outcomeLine("<script>")).toBeNull();
    expect(outcomeLine(null)).toBeNull();
  });
});
