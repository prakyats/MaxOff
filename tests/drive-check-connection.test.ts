import { describe, expect, it } from "vitest";

import { type FoundAccount, notConnected } from "../scripts/staging/connection-state";

const row = (state: string, last_error: string | null = null): FoundAccount => ({
  state,
  last_error,
  updated_at: "2026-12-25T05:40:00Z",
});

describe("what the staging check says when it finds no connection", () => {
  it("nothing, when one account is connected", () => {
    expect(notConnected(200, [row("connected")])).toBeNull();
    expect(notConnected(200, [row("disconnected"), row("connected")])).toBeNull();
  });

  it("how it stands, since when in IST, and what kind of cause", () => {
    expect(notConnected(200, [row("disconnected")])).toMatch(
      /^Staging's Google Drive is disconnected, since .*11:10/,
    );
    expect(
      notConnected(200, [row("needs_reconnect", "Token has been expired or revoked.")]),
    ).toMatch(/needs reconnecting, since .*\. Google refused to renew it\.$/);
    expect(
      notConnected(200, [
        row(
          "needs_reconnect",
          "MaxOff's Drive key changed on this server, so the stored access can't be read. Reconnect.",
        ),
      ]),
    ).toMatch(/MaxOff's key for the stored access has changed\.$/);
    expect(notConnected(200, [])).toBe("Staging's Google Drive was never connected.");
    expect(notConnected(200, [row("connected"), row("connected")])).toMatch(/more than one/);
  });

  it("a database that refused the question is no missing connection", () => {
    for (const status of [401, 500]) {
      const said = notConnected(status, null);
      expect(said).toContain(String(status));
      expect(said).not.toMatch(/disconnected|never|reconnect/);
    }
  });

  it("none of Google's words, and no address", () => {
    const said = notConnected(200, [
      row("needs_reconnect", "someone@example.com lost access to 1AbCdEf"),
    ]);
    expect(said).not.toMatch(/@|example|1AbCdEf/);
  });
});
