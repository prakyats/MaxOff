import type { Metadata } from "next";
import { redirect } from "next/navigation";

// Direct, not via the barrel: see the note in login/page.tsx.
import { SecondStepForm } from "@/core/auth/components/second-step-form";
import { safeNextPath } from "@/core/auth/paths";
import { ME_PATH, SET_PASSWORD_PATH } from "@/core/auth/second-step-paths";
import { offersTwoStep } from "@/core/auth/second-step";
import { getSessionState, NOT_A_MEMBER_PATH, SIGN_OUT_ENDED_PATH } from "@/core/auth/server";
import { readOwnSignIn, readOwnTwoStep } from "@/core/auth/sign-in-status";
import { homeFor } from "@/core/ui/shell/nav";

export const metadata: Metadata = { title: "Two-step sign-in" };

/**
 * The code of two-step sign-in (v7.5, ADR-0019): asked for once an authenticator app is set up, else the
 * app is set up here first. Three people come here: whoever's sign-in owes it (from anywhere,
 * `requireMember()`), whoever turns it on (`?setup=1`: the Owner from Settings; an Admin from Me, while the
 * Owner has it on), and somebody with an app who sets a new password (Auth changes none without the code).
 * Anybody else goes home.
 */
export default async function SecondStepPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string }>;
}) {
  const [{ next, setup }, state] = await Promise.all([searchParams, getSessionState()]);
  const target = safeNextPath(next) ?? undefined;
  if (state.kind === "owed") {
    return (
      <SecondStepForm
        mode={state.code ? "verify" : "setup"}
        why="sign-in"
        owner={state.role === "owner"}
        next={target}
      />
    );
  }
  if (state.kind !== "member") redirect(NOT_A_MEMBER_PATH[state.kind]);

  const { id, role } = state.member;
  const owner = role === "owner";
  const turningOn = setup === "1" && offersTwoStep(role);
  const forPassword = !turningOn && target === SET_PASSWORD_PATH;
  if (!turningOn && !forPassword) redirect(homeFor(role));
  // perf: sequential. Read only for those who stay on this page.
  const [own, choice] = await Promise.all([
    readOwnSignIn(),
    turningOn && !owner ? readOwnTwoStep(id) : null,
  ]);
  if (own?.status === "ended") redirect(SIGN_OUT_ENDED_PATH);
  // An Admin's own choice: nothing to turn on while the Owner has it off, or once theirs is on.
  if (choice && (choice.on || !choice.offered)) redirect(ME_PATH);
  if (forPassword && !own?.code) redirect(SET_PASSWORD_PATH);
  return (
    <SecondStepForm
      mode={own?.code ? "verify" : "setup"}
      why={turningOn ? "turn-on" : "password"}
      owner={owner}
      next={target}
    />
  );
}
