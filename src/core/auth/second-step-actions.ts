"use server";

import { redirect, RedirectType } from "next/navigation";
import { z } from "zod";

import { createServerSupabase, type ServerSupabase } from "@/core/db/server";
import { AppError, action, ok, type Result } from "@/core/errors";
import { revalidateScreens } from "@/core/lib/revalidate-screens";
import type { MemberRole } from "@/core/permissions";
import { homeFor } from "@/core/ui/shell/nav";

import { safeNextPath } from "./paths";
import { ME_PATH, SIGN_IN_SETTINGS_PATH } from "./second-step-paths";
import { landingFor, recordSignIn } from "./record-sign-in";
import {
  authenticatorIssuer,
  isSessionOver,
  KEY_GONE_MESSAGE,
  offersTwoStep,
  TOTP_OFF_MESSAGE,
  totpSwitchedOff,
  TWO_STEP_OFF_MESSAGE,
  WRONG_CODE_MESSAGE,
  WRONG_SETUP_CODE_MESSAGE,
} from "./second-step";
import { getSessionState, leaveEndedSession } from "./server";
import { readOwnTwoStep } from "./sign-in-status";

/**
 * Two-step sign-in's actions (v7.5, ADR-0019). The code is Supabase Auth's (an authenticator app);
 * who is asked for it, and what a sign-in without it may do, is the database's to say
 * (`app.sign_in_owed`, migration v75_two_step_switch).
 */

const codeSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Enter the 6 digits from your authenticator app."));

const verifySchema = z.object({
  code: codeSchema,
  /** The set-up on this screen (`startSecondStepSetup`'s id): its key is what the code is of. */
  setupId: z.uuid().optional(),
  /** Where to go afterwards; validated by `safeNextPath()`. */
  next: z.string().max(2048).optional(),
  /** With the code, two-step sign-in is turned on: the Owner's switch, or an Admin's own. */
  turnOn: z.boolean().optional(),
  /** The code ends their sign-in, which is recorded then. */
  signIn: z.boolean().optional(),
});
export type VerifySecondStepInput = z.input<typeof verifySchema>;

/** Auth's refusal, as the person can act on it: a session that is over signs in again. */
async function refusal(error: { name?: string; code?: string | undefined }): Promise<unknown> {
  if (isSessionOver(error)) return leaveEndedSession();
  // Authenticator apps are switched off for the project (docs/runbooks/two-step-sign-in.md): said plainly.
  return totpSwitchedOff(error.code) ? new AppError("INVALID_STATE", TOTP_OFF_MESSAGE) : error;
}

type Member = { id: string; role: MemberRole };

/** Who may turn it on: the Owner; an Admin, for themselves, while the Owner has it on. */
async function mayTurnOn({ id, role }: Member): Promise<void> {
  if (role === "owner") return;
  if (role !== "admin") throw new AppError("FORBIDDEN");
  if (!(await readOwnTwoStep(id)).offered) {
    throw new AppError("INVALID_STATE", TWO_STEP_OFF_MESSAGE);
  }
}

/** On or off, once the code has passed: the Owner's switch, or an Admin's own choice. */
async function turn(supabase: ServerSupabase, { role }: Member, on: boolean): Promise<void> {
  const { error } = await supabase.rpc(
    role === "owner" ? "second_step_switch" : "second_step_choose",
    { p_on: on },
  );
  if (error) throw error;
  revalidateScreens();
}

async function authenticators(supabase: ServerSupabase) {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw await refusal(error);
  return data.all.filter((factor) => factor.factor_type === "totp");
}
type Authenticators = Awaited<ReturnType<typeof authenticators>>;

/** The one they set up. The others are set-ups not finished yet. */
const theirApp = (apps: Authenticators) => apps.find((one) => one.status === "verified");

/**
 * The code from the app: this session has passed it from here on (`aal2`). It is of the app they set up; or,
 * while they are setting one up, of the key on their screen or of one started just before it. A phone may load
 * MaxOff again on the way back from the authenticator app, with a new key, and the one they added counts.
 */
async function enterCode(
  supabase: ServerSupabase,
  apps: Authenticators,
  code: string,
  setupId?: string,
): Promise<void> {
  const own = theirApp(apps);
  const started = setupId ? unfinished(apps) : [];
  const keys = own
    ? [own]
    : [
        ...started.filter((one) => one.id === setupId),
        ...started.filter((one) => one.id !== setupId),
      ];
  let wrong = false;
  for (const key of keys) {
    const error = await tryCode(supabase, key.id, code);
    if (!error) return;
    // Theirs to fix, while the key they were given is there to use.
    if (error.code === "mfa_verification_failed") wrong ||= key.id === (own?.id ?? setupId);
    // Gone since it was listed; anything else is not about the code.
    else if (error.code !== "mfa_factor_not_found") throw await refusal(error);
  }
  if (wrong) {
    const message = own ? WRONG_CODE_MESSAGE : WRONG_SETUP_CODE_MESSAGE;
    throw new AppError("VALIDATION", undefined, { fieldErrors: { code: [message] } });
  }
  // The key on their screen is gone: it fetches a new one (`second-step-form.tsx`).
  throw new AppError(
    "CONFLICT",
    setupId ? KEY_GONE_MESSAGE : "Set up your authenticator app first.",
  );
}

/**
 * One key's code: Auth is asked for a check, then given the code. It wants both from one address, and two calls
 * of a Worker may leave by different ones: asked again then, a few times.
 */
async function tryCode(supabase: ServerSupabase, factorId: string, code: string) {
  for (let tries = 1; ; tries += 1) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    if (error?.code !== "mfa_ip_address_mismatch" || tries === 4) return error;
  }
}

/** The set-ups not finished yet, the newest first. */
function unfinished<T extends { status: string; created_at: string }>(apps: T[]): T[] {
  return apps
    .filter((one) => one.status === "unverified")
    .sort((a, b) => b.created_at.localeCompare(a.created_at, "en"));
}

/** A set-up as its screen shows it. `id` goes back with the code. */
export type SecondStepSetup = { id: string; qrCode: string; secret: string; uri: string };

/** How many set-ups of one person may be open at once: this screen's, and what a reload or a tab left. */
const OPEN_SETUPS = 3;

/**
 * Starts setting the app up: a key for it, unused until its first code. For a sign-in that owes a code and
 * has no app yet, and for whoever may turn it on (`mayTurnOn`). The ones started just
 * before stand beside it (`enterCode`), the oldest gives way, and Auth itself lets go of one that was not
 * finished in a few minutes. Each has a name of its own, which Auth asks for and nobody sees, so two started
 * at the same moment never meet.
 */
export const startSecondStepSetup = action(async (): Promise<Result<SecondStepSetup>> => {
  const state = await getSessionState();
  if (state.kind === "ended") return leaveEndedSession();
  if (state.kind !== "owed" && state.kind !== "member") throw new AppError("UNAUTHENTICATED");
  if (state.kind === "member") await mayTurnOn(state.member);
  const supabase = await createServerSupabase();
  const apps = await authenticators(supabase);
  if (theirApp(apps)) {
    throw new AppError("CONFLICT", "Your authenticator app is already set up. Enter its code.");
  }
  for (const one of unfinished(apps).slice(OPEN_SETUPS - 1)) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: one.id });
    // Already gone is removed.
    if (error && error.code !== "mfa_factor_not_found") throw await refusal(error);
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `MaxOff ${crypto.randomUUID()}`,
    issuer: authenticatorIssuer(process.env.NEXT_PUBLIC_APP_ENV),
  });
  if (error) throw await refusal(error);
  return ok({
    id: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
    uri: data.totp.uri,
  });
});

/**
 * The code, and on: a sign-in that owed it is one now, so it is recorded and lands where it was going; the
 * Owner's from Settings turns two-step sign-in on, an Admin's from Me theirs; a session that came for a new
 * password goes back to it.
 * A wrong code says so and changes nothing.
 */
export const verifySecondStep = action(
  async (input: VerifySecondStepInput): Promise<Result<never>> => {
    const { code, setupId, next, turnOn, signIn } = verifySchema.parse(input);
    const state = await getSessionState();
    if (state.kind === "ended") return leaveEndedSession();
    if (state.kind !== "owed" && state.kind !== "member") throw new AppError("UNAUTHENTICATED");
    if (turnOn) {
      if (state.kind !== "member") throw new AppError("FORBIDDEN");
      await mayTurnOn(state.member);
    }
    const supabase = await createServerSupabase();
    const apps = await authenticators(supabase);
    // The Owner made them Crew while they stood at this screen: there is no code to enter any more.
    const noneNeeded = state.kind === "member" && !turnOn && !theirApp(apps);
    if (!noneNeeded) await enterCode(supabase, apps, code, setupId);

    if (turnOn && state.kind === "member") {
      await turn(supabase, state.member, true);
      redirect(
        state.member.role === "owner" ? SIGN_IN_SETTINGS_PATH : ME_PATH,
        RedirectType.replace,
      );
    }
    // Theirs still when it was turned off meanwhile: this is the sign-in, whatever it asked for.
    if (state.kind === "owed" || signIn) {
      const role = await recordSignIn(
        supabase,
        state.kind === "owed" ? state.userId : state.member.id,
      );
      // Null would be a code the database does not see: never let in, never in a loop.
      if (!role) throw new AppError("UNAUTHENTICATED");
      redirect(await landingFor(role, next), RedirectType.replace);
    }
    redirect(safeNextPath(next) ?? homeFor(state.member.role), RedirectType.replace);
  },
);

/**
 * Off, with a code: the Owner's switch, and everybody keeps the app they set up; or an Admin's own, and their
 * app goes with it.
 */
export const turnOffTwoStep = action(async (input: { code: string }): Promise<Result<null>> => {
  const { code } = z.object({ code: codeSchema }).parse(input);
  const state = await getSessionState();
  if (state.kind === "ended") return leaveEndedSession();
  if (state.kind !== "member") throw new AppError("UNAUTHENTICATED");
  if (!offersTwoStep(state.member.role)) throw new AppError("FORBIDDEN");
  const supabase = await createServerSupabase();
  const apps = await authenticators(supabase);
  // Off already: the answer was lost on the way here, or another tab of theirs was first.
  if (!theirApp(apps) && !(await readOwnTwoStep(state.member.id)).on) {
    revalidateScreens();
    return ok(null);
  }
  await enterCode(supabase, apps, code);
  await turn(supabase, state.member, false);
  return ok(null);
});
