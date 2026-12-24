import "server-only";

import type { ServerSupabase } from "@/core/db/server";
import { AppError } from "@/core/errors";
import { readOwnOnboarding } from "@/core/notifications/onboarding";
import type { MemberRole } from "@/core/permissions";
import { homeFor } from "@/core/ui/shell/nav";

import { safeNextPath, signInLanding } from "./paths";
import { leaveEndedSession, setHomeHint } from "./server";
import { sessionMetaArgs } from "./session-meta";
import { readSignInStatus } from "./sign-in-status";

export const INACTIVE_MESSAGE = "This account is not active. Ask the Owner.";

/**
 * Records the login and refuses (ending the session) anyone who is not an active member. Returns the
 * role, and sets the home hint from it (2.7): the caller redirects straight to the role's home, and the
 * next cold start's `/` is answered by the proxy. **Null when the sign-in still owes its code**
 * (two-step sign-in, ADR-0019): it is not one yet, and is recorded once the code has passed. A session Auth
 * has ended meanwhile (a new password on another device, a reset) signs in again: their account is as it was.
 */
export async function recordSignIn(
  supabase: ServerSupabase,
  userId: string,
): Promise<MemberRole | null> {
  const own = await readSignInStatus(supabase);
  if (own?.status === "owed") return null;
  if (own?.status === "ended") return leaveEndedSession();
  if (own?.status !== "active") {
    await supabase.auth.signOut({ scope: "local" });
    throw new AppError("FORBIDDEN", INACTIVE_MESSAGE);
  }
  const { error } = await supabase.rpc("session_login", await sessionMetaArgs());
  if (error) {
    await supabase.auth.signOut({ scope: "local" });
    throw error;
  }
  await setHomeHint(userId, own.role);
  return own.role;
}

/**
 * Where a sign-in lands: straight to the role's home (not through `/`, one hop fewer, 2.7); the
 * optional `next` wins when it is a safe path; a new joiner with an unfinished walkthrough lands on
 * the welcome screen, on any device (owner 2026-10-06; before, only in the installed iPhone app).
 */
export async function landingFor(
  role: MemberRole,
  next: string | null | undefined,
): Promise<string> {
  return signInLanding({
    next,
    home: homeFor(role),
    walkthroughUnfinished: safeNextPath(next) === null && (await walkthroughUnfinished()),
  });
}

/** Whether the caller is a new joiner whose walkthrough is still open (5.5, owner 2026-10-06, 2). */
async function walkthroughUnfinished(): Promise<boolean> {
  const onboarding = await readOwnOnboarding();
  return onboarding !== null && !onboarding.finished;
}
