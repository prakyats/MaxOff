import { describe, expect, it } from "vitest";

import { SIGNED_OUT_STATUS } from "@/core/auth/signed-out";

import { announceAppUpdated, appNotice, noteActionAnswer } from "./app-updated";

describe("what the notice at the top says (v7.5)", () => {
  it("signed out until an answer from the app itself; an error says neither", () => {
    noteActionAnswer(200);
    expect(appNotice()).toBeNull();
    noteActionAnswer(SIGNED_OUT_STATUS);
    expect(appNotice()).toBe("signed-out");
    for (const status of [404, 413, 500, 503]) {
      noteActionAnswer(status);
      expect(appNotice(), String(status)).toBe("signed-out");
    }
    // An answer, or an action's redirect: signed in again from another tab.
    for (const status of [200, 303]) {
      noteActionAnswer(SIGNED_OUT_STATUS);
      noteActionAnswer(status);
      expect(appNotice(), String(status)).toBeNull();
    }
  });

  it("a newer build stays said until the reload, whatever is answered after it", () => {
    announceAppUpdated();
    for (const status of [SIGNED_OUT_STATUS, 200]) {
      noteActionAnswer(status);
      expect(appNotice()).toBe("updated");
    }
  });
});
