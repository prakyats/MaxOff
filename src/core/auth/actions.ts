"use server";

import { headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";

import { createServerSupabase } from "@/core/db/server";
import { AppError, action, ok, type Result } from "@/core/errors";

import { verifyAuthLink } from "./links";
import { LOGIN_PATH, secondStepPath, WELCOME_PATH } from "./paths";
import { SET_PASSWORD_PATH } from "./second-step-paths";
import { INACTIVE_MESSAGE, landingFor, recordSignIn } from "./record-sign-in";
import {
  type ConfirmLinkInput,
  confirmLinkSchema,
  type LoginInput,
  loginSchema,
  type LogoutInput,
  logoutSchema,
  type PasswordResetInput,
  passwordResetSchema,
  type SetPasswordInput,
  setPasswordSchema,
} from "./schemas";
import { isSessionOver } from "./second-step";
import { leaveEndedSession, setHomeHint } from "./server";
import { sessionMetaArgs } from "./session-meta";
import { readSignInStatus } from "./sign-in-status";

/**
 * The sign-in, sign-out and password actions (ARCHITECTURE §4.2: zod → Supabase Auth →
 * transition function → redirect, wrapped in `action()` so the form only ever sees a
 * `Result`). Session events go through `session_login()` / `session_sign_out()` (1.2 and 3b.1
 * migrations); nothing here writes a table directly.
 */

export const login = action(async (input: LoginInput): Promise<Result<never>> => {
  const { email, password, next } = loginSchema.parse(input);
  const supabase = await createServerSupabase();

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;

  const role = await recordSignIn(supabase, data.user.id);
  // Two-step sign-in (ADR-0019): the code first, then where they were going.
  // Replace, never push: a server action's redirect adds history by default, and sign-in is a
  // one-time screen that must not sit under home (§14.2 e).
  redirect(role ? await landingFor(role, next) : secondStepPath(next), RedirectType.replace);
});

/**
 * "Sign out of this device" (ADR-0012 amendment 2026-09-27, PRODUCT §4.2): for a lost or shared
 * device only. It ends this device's session and records `session_events(logout)`; it is **not**
 * attendance (`session_sign_out()` never touches the day). Other signed-in devices stay in. A
 * session whose member is no longer active can't record anything (UNAUTHENTICATED from the
 * function) and is simply ended.
 */
export const logout = action(async (input?: LogoutInput): Promise<Result<never>> => {
  const { pushEndpoint } = logoutSchema.parse(input ?? {});
  const supabase = await createServerSupabase();
  const { data: claims } = await supabase.auth.getClaims();

  if (claims?.claims.sub) {
    // "Sign out of this device" ends push here too (kickoff 5 decision 1, WORKFLOWS §9a): the
    // browser's subscription for this device, when the page could read it, is deleted first.
    if (pushEndpoint) {
      const { error } = await supabase.rpc("push_subscription_remove", { endpoint: pushEndpoint });
      if (error && error.message !== "UNAUTHENTICATED") throw error;
    }
    const { error } = await supabase.rpc("session_sign_out", await sessionMetaArgs());
    if (error && error.message !== "UNAUTHENTICATED") throw error;
  }

  await supabase.auth.signOut({ scope: "local" });
  // Replace: the page you signed out from is not something back should return to (§14.2 e).
  redirect(`${LOGIN_PATH}?reason=signed_out`, RedirectType.replace);
});

/**
 * "Continue to MaxOff" on `/auth/confirm` (ADR-0012; the 3cB review). The page's GET shows the
 * button and verifies nothing, so a chat drawing a link preview or a mail scanner fetching the
 * link spends nothing; this POST is where the one-time token is verified, with the outcome the
 * GET handler had before: the session cookies, `/set-password`, or the sign-in page with the
 * reason (expired or already used, or not an active member). Replace, never push: the Continue
 * page is a one-time screen and must not sit under what follows it (ARCHITECTURE §14.2 e).
 */
export const confirmAuthLink = action(async (input: ConfirmLinkInput): Promise<Result<never>> => {
  const { tokenHash, type } = confirmLinkSchema.parse(input);
  const target = await verifyAuthLink({ tokenHash, type, headers: await headers() });
  redirect(target, RedirectType.replace);
});

/**
 * Sets the password of the current session, opened by a recovery or an invite link through
 * `/auth/confirm`. The status is checked again before anything changes, so a session that
 * turned inactive in between changes nothing and is ended. For an **invited** person this is
 * the accept step: once the password is stored, `member_accept_invite()` makes them active,
 * the login is recorded and they land on their profile.
 */
export const setPassword = action(async (input: SetPasswordInput): Promise<Result<never>> => {
  const { password } = setPasswordSchema.parse(input);
  const supabase = await createServerSupabase();

  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) throw new AppError("UNAUTHENTICATED", "This link has expired. Ask for a new one.");
  const own = await readSignInStatus(supabase);
  const codeFirst = secondStepPath(SET_PASSWORD_PATH);
  // Two-step sign-in (ADR-0019): the code comes before a new password.
  if (own?.status === "owed") redirect(codeFirst, RedirectType.replace);
  // Saved on another device already: Auth ended this session then. Signed in again, not switched off.
  if (own?.status === "ended") return leaveEndedSession();
  if (own?.status !== "active" && own?.status !== "invited") {
    await supabase.auth.signOut({ scope: "local" });
    throw new AppError("FORBIDDEN", INACTIVE_MESSAGE);
  }

  const { error } = await supabase.auth.updateUser({ password });
  // Auth itself changes no password without the code of somebody who has one, on or off.
  if (error?.code === "insufficient_aal") redirect(codeFirst, RedirectType.replace);
  if (error && isSessionOver(error)) return leaveEndedSession();
  if (error) throw error;

  if (own.status === "invited") {
    const { error: acceptError } = await supabase.rpc("member_accept_invite");
    if (acceptError) throw acceptError;
    const role = await recordSignIn(supabase, userId);
    redirect(role ? WELCOME_PATH : secondStepPath(WELCOME_PATH), RedirectType.replace);
  }

  await setHomeHint(userId, own.role);
  // A reset password signs in too: a new joiner with an unfinished walkthrough lands on the
  // welcome screen (owner 2026-10-06), everyone else home. Replace: the set-password screen is
  // one-time and never stays in the back stack (§14.2 e).
  redirect(await landingFor(own.role, null), RedirectType.replace);
});

/**
 * Sends the recovery email through Supabase Auth (the `recovery` template links to
 * `/auth/confirm`). The answer is the same whether or not the address belongs to a member, so
 * the form can't be used to list the team; only a rate limit is reported.
 */
export const requestPasswordReset = action(
  async (input: PasswordResetInput): Promise<Result<{ sent: true }>> => {
    const { email } = passwordResetSchema.parse(input);
    const supabase = await createServerSupabase();

    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error && error.code?.includes("rate_limit")) throw error;
    // The reply stays uniform, but a broken mail setup must not be invisible: code only.
    if (error) console.error(`[auth] password reset request failed (${error.code ?? "no code"})`);

    return ok({ sent: true });
  },
);
