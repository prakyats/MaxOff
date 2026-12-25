/**
 * Two-step sign-in's words and small rules (v7.5, ADR-0019), pure so the actions, the screens and the
 * tests share one answer. Who is asked for a code is not here: the database says it
 * (`app.sign_in_owed`).
 */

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
 * nobody is left trying again (docs/runbooks/two-step-sign-in.md). The Owner is who can switch them on.
 */
export function totpOffMessage(owner: boolean): string {
  const why =
    "authenticator apps are switched off in Supabase (Authentication, then Multi-Factor).";
  return owner
    ? `Codes can't be used right now: ${why}`
    : `Codes can't be used right now. Tell the Owner: ${why}`;
}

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

/** What turning it off means: it is theirs alone. */
export const TURN_OFF_OWN_TEXT =
  "Enter your code to confirm. Then only your password signs you in.";

/** An authenticator key as it is read out or typed: in fours. */
export function keyInFours(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, "$1 ");
}
