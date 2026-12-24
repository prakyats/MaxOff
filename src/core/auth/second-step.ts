import type { MemberRole } from "@/core/permissions";

/**
 * Two-step sign-in's words and small rules (v7.5, ADR-0019), pure so the actions, the screens and the
 * tests share one answer. Who is asked for a code is not here: the database says it
 * (`app.sign_in_owed`).
 */

/**
 * Who it is for: a must for the Owner while it is on, and each Admin's own choice (owner 26 Nov and 23 Dec
 * 2026). Crew sign in with their password.
 */
export function offersTwoStep(role: MemberRole): boolean {
  return role === "owner" || role === "admin";
}

export const WRONG_CODE_MESSAGE =
  "That code didn't work. Check the time on your phone is right, then try the newest code.";

/** While the app is being set up it may hold a key that has run out: named, or no new code would ever do. */
export const WRONG_SETUP_CODE_MESSAGE =
  "That code didn't work. Check the time on your phone is right. If MaxOff was in your app already, remove it and add this key.";

/** The key on the screen is no longer the one to use: the screen fetches a new one as it says this. */
export const KEY_GONE_MESSAGE =
  "That key has run out. Remove it from your app, add this new one, then enter its code.";

/**
 * Authenticator apps are switched off for the Supabase project: said plainly instead of a generic error, so
 * nobody is left trying again (docs/runbooks/two-step-sign-in.md).
 */
export const TOTP_OFF_MESSAGE =
  "Codes can't be used right now: authenticator apps are switched off in Supabase (Authentication, then Multi-Factor).";

export function totpSwitchedOff(code: string | undefined): boolean {
  return code === "mfa_totp_enroll_not_enabled" || code === "mfa_totp_verify_not_enabled";
}

/** Auth says this session no longer exists, whatever its token says. */
export function isSessionOver(error: { name?: string; code?: string | undefined }): boolean {
  return (
    error.name === "AuthSessionMissingError" ||
    error.code === "session_not_found" ||
    error.code === "session_expired" ||
    error.code === "user_not_found"
  );
}

/** The name the authenticator app shows beside the code; the test sites say so. */
export function authenticatorIssuer(appEnv: string | undefined): string {
  return appEnv === "production" ? "MaxOff" : "MaxOff (test)";
}

/** What turning it off in Me means to an Admin. */
export const TURN_OFF_OWN_TEXT =
  "Enter your code to confirm. Then only your password signs you in.";

/** Why an Admin cannot turn it on: the Owner's switch comes first. */
export const TWO_STEP_OFF_MESSAGE = "Two-step sign-in is off. The Owner turns it on in Settings.";

/** An authenticator key as it is read out or typed: in fours. */
export function keyInFours(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}
