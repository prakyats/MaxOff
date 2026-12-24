import { redirect } from "next/navigation";

import { getSessionState, NOT_A_MEMBER_PATH } from "@/core/auth/server";
import { homeFor } from "@/core/ui/shell/nav";

/**
 * `/` is a router, not a landing page (the app is internal): a member goes to their role's
 * home, a session whose member is not active is ended, one that still owes its code (two-step
 * sign-in) is asked for it, and everyone else signs in.
 *
 * Since 2.7 this is the **fallback**: the proxy answers `/` itself (signed out → /login, a
 * valid home hint → the home; `core/auth/home-hint.ts`). It renders only for a signed-in
 * person with no usable hint, and reads the member row to decide.
 */
export default async function Home() {
  const state = await getSessionState();
  if (state.kind === "member") redirect(homeFor(state.member.role));
  redirect(NOT_A_MEMBER_PATH[state.kind]);
}
