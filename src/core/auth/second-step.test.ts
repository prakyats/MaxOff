import { describe, expect, it } from "vitest";

import { secondStepPath } from "./paths";
import {
  authenticatorIssuer,
  isSessionOver,
  keyInFours,
  lostPhoneText,
  totpSwitchedOff,
} from "./second-step";

describe("two-step sign-in's small rules (v7.5, ADR-0019)", () => {
  it("asks for the code first, then goes on to a safe path only", () => {
    expect(secondStepPath("/tasks/1?tab=chat")).toBe("/second-step?next=%2Ftasks%2F1%3Ftab%3Dchat");
    for (const next of [null, undefined, "", "//evil.example", "https://evil.example", "/login"]) {
      expect(secondStepPath(next)).toBe("/second-step");
    }
  });

  it("knows a session Auth has ended from a refusal about the code", () => {
    expect(isSessionOver({ name: "AuthSessionMissingError" })).toBe(true);
    expect(isSessionOver({ name: "AuthApiError", code: "session_not_found" })).toBe(true);
    expect(isSessionOver({ name: "AuthApiError", code: "mfa_verification_failed" })).toBe(false);
    expect(isSessionOver({ name: "AuthRetryableFetchError" })).toBe(false);
  });

  it("knows when authenticator apps are switched off for the project", () => {
    expect(totpSwitchedOff("mfa_totp_enroll_not_enabled")).toBe(true);
    expect(totpSwitchedOff("mfa_totp_verify_not_enabled")).toBe(true);
    expect(totpSwitchedOff("mfa_verification_failed")).toBe(false);
    expect(totpSwitchedOff(undefined)).toBe(false);
  });

  it("says who can help without the phone: the Owner, and for the Owner the key they kept", () => {
    expect(lostPhoneText({ owner: false, forPassword: false })).toMatch(
      /^Ask the Owner .* in Me\.$/,
    );
    expect(lostPhoneText({ owner: false, forPassword: true })).toMatch(
      /^Ask the Owner .* new link\.$/,
    );
    for (const forPassword of [false, true]) {
      expect(lostPhoneText({ owner: true, forPassword })).toMatch(/^Add the key you kept/);
    }
  });

  it("names the test sites apart in the authenticator app", () => {
    expect(authenticatorIssuer("production")).toBe("MaxOff");
    expect(authenticatorIssuer("staging")).toBe("MaxOff (test)");
    expect(authenticatorIssuer(undefined)).toBe("MaxOff (test)");
  });

  it("writes the key in fours", () => {
    expect(keyInFours("ABCDEFGHIJ")).toBe("ABCD EFGH IJ");
    expect(keyInFours("ABCDEFGH")).toBe("ABCD EFGH");
  });
});
