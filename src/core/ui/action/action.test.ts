import { describe, expect, it } from "vitest";

import { SIGNED_OUT_ANSWER } from "@/core/auth/signed-out";
import { ERROR_MESSAGES } from "@/core/errors/codes";

import {
  isNetworkError,
  mayBeSaved,
  NETWORK_ERROR_CREATE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  thrownMessage,
} from "./network-error";
import { workingLabel } from "./working-label";

describe("workingLabel", () => {
  it.each([
    ["Save", "Saving…"],
    ["Save changes", "Saving changes…"],
    ["Approve 3", "Approving 3…"],
    ["Deactivate Ravi", "Deactivating Ravi…"],
    ["Reject request", "Rejecting request…"],
    ["Cancel leave", "Cancelling leave…"],
    ["Log out", "Logging out…"],
    ["Withdraw request", "Withdrawing request…"],
    ["Send invite", "Sending invite…"],
    ["Start day", "Starting day…"],
    ["Submit", "Submitting…"],
    ["Remove Diwali", "Removing Diwali…"],
    ["Agree", "Agreeing…"],
    ["", "Working…"],
    ["I'm working today", "Working…"],
    ["3 left", "Working…"],
  ])("%s → %s", (label, expected) => {
    expect(workingLabel(label)).toBe(expected);
  });
});

describe("isNetworkError", () => {
  it("recognises every browser's failed fetch and a gateway's page", () => {
    for (const message of [
      "Failed to fetch",
      "NetworkError when attempting to fetch resource.",
      "Load failed",
      "An unexpected response was received from the server.",
    ]) {
      expect(isNetworkError(new TypeError(message))).toBe(true);
    }
  });

  it("recognises an answer cut off halfway (v7.0)", () => {
    for (const message of [
      "network error",
      "The network connection was lost.",
      "Connection closed.",
      "Minified React error #412; visit https://react.dev/errors/412 for the full message",
    ]) {
      expect(isNetworkError(new TypeError(message)), message).toBe(true);
    }
    expect(isNetworkError(new Error("Minified React error #418; visit …"))).toBe(false);
  });

  it("leaves real errors to the error boundary", () => {
    expect(isNetworkError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isNetworkError("Failed to fetch")).toBe(false);
    expect(isNetworkError(null)).toBe(false);
  });
});

describe("mayBeSaved: what was sent may be saved without anybody knowing", () => {
  const refused = (code: string) => ({ ok: false, error: { code, message: "…" } });

  it("is so when the database was given up on, and stays so through a refusal or a field to fix", () => {
    expect(mayBeSaved(refused("INTERNAL"), false)).toBe(true);
    expect(mayBeSaved(refused("VALIDATION"), true)).toBe(true);
    expect(mayBeSaved(undefined, true)).toBe(true);
  });

  it("is over once one is answered well, and never begins with a definite refusal", () => {
    expect(mayBeSaved({ ok: true, data: null }, true)).toBe(false);
    for (const code of ["VALIDATION", "FORBIDDEN", "NOT_FOUND", "INVALID_STATE", "CONFLICT"]) {
      expect(mayBeSaved(refused(code), false), code).toBe(false);
    }
    expect(mayBeSaved(undefined, false)).toBe(false);
    // MaxOff was updated, or the sign-in had ended: nothing ran.
    const notRun = { ok: false, error: { code: "INTERNAL", message: "…", notRun: true } };
    expect(mayBeSaved(notRun, false)).toBe(false);
    expect(mayBeSaved(notRun, true)).toBe(true);
  });
});

describe("thrownMessage", () => {
  it("says what happened: no answer, signed out, or something on our side", () => {
    const lost = new TypeError("Failed to fetch");
    expect(thrownMessage(lost)).toBe(NETWORK_ERROR_MESSAGE);
    expect(thrownMessage(lost, NETWORK_ERROR_CREATE_MESSAGE)).toBe(NETWORK_ERROR_CREATE_MESSAGE);
    expect(thrownMessage(new Error(SIGNED_OUT_ANSWER))).toBe(
      "You're signed out. Sign in to carry on.",
    );
    expect(thrownMessage(new Error('Server Action "x" was not found on the server.'))).toBe(
      "MaxOff was updated. Reload to carry on.",
    );
    expect(thrownMessage(new Error("boom"))).toBe(ERROR_MESSAGES.INTERNAL);
  });
});
