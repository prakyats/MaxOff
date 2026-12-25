import "server-only";

import { createServerSupabase, type ServerSupabase } from "@/core/db/server";
import type { MemberRole } from "@/core/permissions";

/**
 * What the caller's own sign-in is (`sign_in_status()`, migration v75_two_step_switch):
 * - `active`, `invited`, `deactivated`: the member's status;
 * - `owed`: somebody who has two-step sign-in on and still owes its code (ADR-0019). The
 *   database answers such a session nothing else;
 * - `ended`: Auth has ended this session, though its token still reads as valid for up to an hour (a code
 *   ends a person's other sessions that never had one, a new password all others, a reset every one).
 */
export type SignInStatus = {
  status: "active" | "invited" | "deactivated" | "owed" | "ended";
  role: MemberRole;
  /** An authenticator app is set up: the code is asked for, else the app is set up first. */
  code: boolean;
};

/** Null when the session's person is not on the team. */
export async function readSignInStatus(
  supabase: Pick<ServerSupabase, "rpc">,
): Promise<SignInStatus | null> {
  const { data, error } = await supabase.rpc("sign_in_status");
  if (error) throw error;
  return data as SignInStatus | null;
}

/** The same, for a page. */
export async function readOwnSignIn(): Promise<SignInStatus | null> {
  return readSignInStatus(await createServerSupabase());
}

/** Whether two-step sign-in is on for the caller, as their own row has it (Me). */
export async function readOwnTwoStep(userId: string): Promise<boolean> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("members")
    .select("second_step_since")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.second_step_since != null;
}
