import type { Metadata } from "next";
import { redirect } from "next/navigation";

// Direct, not via the barrel: see the note in login/page.tsx.
import { SetPasswordForm } from "@/core/auth/components/set-password-form";
import { EXPIRED_LINK_PATH } from "@/core/auth/links";
import { secondStepPath } from "@/core/auth/paths";
import { SET_PASSWORD_PATH } from "@/core/auth/second-step-paths";
import { getSessionState, SIGN_OUT_ENDED_PATH } from "@/core/auth/server";

import { SetPasswordIntro } from "./intro";

export const metadata: Metadata = { title: "Set your password" };

/**
 * Reached from a recovery link (`/auth/confirm`). It needs the session that link opened;
 * without one the link was never verified, so back to sign in with the reason.
 */
export default async function SetPasswordPage() {
  const state = await getSessionState();
  if (state.kind === "none") redirect(EXPIRED_LINK_PATH);
  if (state.kind === "ended") redirect(SIGN_OUT_ENDED_PATH);
  // Two-step sign-in (ADR-0019): the code comes before a new password.
  if (state.kind === "owed") redirect(secondStepPath(SET_PASSWORD_PATH));

  return (
    <>
      <SetPasswordIntro />
      <SetPasswordForm />
    </>
  );
}
