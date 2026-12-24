import { randomBytes } from "node:crypto";

import { expect, type Locator, type Page, test, type TestInfo } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";
import { ROLE_LABELS } from "../../src/core/lib/role-labels";
import type { ShellRole } from "../../src/core/ui/shell/viewer";
import { hydrated } from "../helpers";
import { markStepsBack, stepBackLanded } from "../step-back";
import { codeFrom, wrongCodeFor } from "../totp";
import {
  chooseNewPassword,
  codeBox,
  codeScreen,
  enterPassword,
  keyOnScreen,
  turnOnFromMe,
  twoStepButton,
  twoStepLine,
  twoStepStatus,
} from "../two-step-screens";
import { justLooking } from "./role";

/**
 * v7.5, second part, walked on its branch preview as the walk's role (docs/handoff/phase-v75b.md): Me in
 * its short form, Your information and the guide; and as the Owner, two-step sign-in from off to off, with
 * an Admin of the walk's own.
 *
 * The switch is the whole team's, so the Owner's walk needs staging to itself. It ends as it began, passed or
 * failed: the switch off, the Owner without an authenticator app, its own Admin switched off. The report is
 * public, so no test ends on the set-up screen (each one's last screen is in it).
 */
const ROLE = (process.env.WALK_ROLE ?? "owner") as ShellRole;
const isPhone = (info: TestInfo) => info.project.name.startsWith("phone");
const pressOn = (info: TestInfo) => (target: Locator) =>
  isPhone(info) ? target.tap() : target.click();
const row = (page: Page, slot: string) => page.locator(`[data-slot="${slot}"]`);

/** The page as its role meets it: ready, the start-day question answered with Just looking. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await hydrated(page);
  await justLooking(page);
}

test("Me: a line each, the rest one tap in, and back closes it", async ({ page }, info) => {
  const press = pressOn(info);
  await open(page, "/me");
  await expect(row(page, "me-leave-link")).toHaveCount(ROLE === "owner" ? 0 : 1);
  await expect(row(page, "me-work-link")).toHaveCount(ROLE === "owner" ? 0 : 1);
  await expect(twoStepLine(page)).toHaveCount(ROLE === "staff" ? 0 : 1);

  await press(row(page, "me-identity"));
  const profile = page.getByRole("dialog", { name: "Your profile" });
  await expect(profile.locator('[data-slot="me-email"]')).toBeVisible();
  await expect(profile.getByRole("button", { name: "Edit profile" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("your-profile.png") });
  await page.goBack();
  await expect(profile).toHaveCount(0);

  await press(row(page, "me-notifications"));
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/me$/);
});

test("Your information: five lines, each opens, and back returns to Me", async ({ page }, info) => {
  const press = pressOn(info);
  await open(page, "/me");
  await press(row(page, "me-privacy-link"));
  await expect(page).toHaveURL(/\/me\/privacy$/);
  const lines = page.locator('[data-slot="privacy-notice"] summary');
  await expect(lines).toHaveCount(5);
  for (let index = 0; index < 5; index += 1) {
    await press(lines.nth(index));
    await expect(page.locator('[data-slot="privacy-notice"] details').nth(index)).toHaveAttribute(
      "open",
      "",
    );
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/me$/);
});

test("the guide has the topics of this release", async ({ page }) => {
  await open(page, "/me/guide");
  const own = {
    owner: ["Ask for a code at sign-in"],
    admin: ["Add a code to your sign-in"],
    staff: [],
  }[ROLE];
  for (const topic of ["How MaxOff uses your information", ...own]) {
    await page.locator('[data-slot="guide-search"]').fill(topic);
    await expect(page.locator("main").getByText(topic, { exact: true }).first()).toBeVisible();
  }
});

/** The walk's own Admin, made once and used again by every later walk. */
const ADMIN = { email: "walk-two-step@maxoff.invalid", name: "Walk Two-step" };

test("two-step sign-in, from off to off", async ({ page, browser }, info) => {
  test.skip(ROLE !== "owner", "the switch is the Owner's");
  test.setTimeout(8 * 60_000);
  const press = pressOn(info);
  let password = randomBytes(18).toString("base64url");
  const { service } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const owner = await caller(page);
  const appsOf = async (userId: string) =>
    (await service.auth.admin.mfa.listFactors({ userId })).data?.factors ?? [];
  const removeApp = async (userId: string) => {
    for (const { id } of await appsOf(userId)) {
      await service.auth.admin.mfa.deleteFactor({ id, userId });
    }
  };
  const adminId = await walkAdmin(service, owner, password);
  // Another device: the Admin's own browser, at the walk's size.
  const newDevice = async () => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    await context.addInitScript(markStepsBack);
    return context.newPage();
  };
  const nextStep = async (screen: Page, name: "Turn on" | "Continue") =>
    press(screen.getByRole("button", { name }));
  const meSays = async (screen: Page, how: "On" | "Off") => {
    await open(screen, "/me");
    await expect(twoStepLine(screen)).toHaveText(`Two-step sign-in${how}`);
  };

  try {
    const before = await newDevice();
    await enterPassword(before, ADMIN.email, password, { press });
    await expect(before).toHaveURL(/\/today$/);

    // Off. "Not now" leaves it off.
    await meSays(page, "Off");
    await press(twoStepLine(page));
    await expect(page).toHaveURL(/\/settings\/sign-in$/);
    await expect(twoStepStatus(page)).toHaveText("· Off");
    await page.screenshot({ path: info.outputPath("off.png") });
    const ask = page.getByRole("dialog", { name: "Turn on two-step sign-in?" });
    await press(twoStepButton(page));
    await press(ask.getByRole("button", { name: "Set up my code" }));
    await codeScreen(page, "Set up two-step sign-in");
    await press(page.getByRole("link", { name: "Not now" }));
    await expect(twoStepStatus(page)).toHaveText("· Off");

    // The Owner's own code: a wrong one, then the right one, and it is on.
    await press(twoStepButton(page));
    await press(ask.getByRole("button", { name: "Set up my code" }));
    await codeScreen(page, "Set up two-step sign-in");
    const ownerKey = await keyOnScreen(page, press);
    await codeBox(page).fill(wrongCodeFor(ownerKey));
    await nextStep(page, "Turn on");
    await expect(page.getByText("That code didn't work.")).toBeVisible();
    await codeBox(page).fill(codeFrom(ownerKey));
    await nextStep(page, "Turn on");
    await expect(page).toHaveURL(/\/settings\/sign-in$/);
    await expect(twoStepStatus(page)).toHaveText("· On");
    await page.screenshot({ path: info.outputPath("on.png") });

    // An Admin who was signed in carries on; one who chose nothing signs in as always.
    await before.goto("/tasks");
    await expect(before).toHaveURL(/\/tasks$/);
    const device = await newDevice();
    await enterPassword(device, ADMIN.email, password, { next: "/tasks/all", press });
    await expect(device).toHaveURL(/\/tasks\/all$/);

    // Their own choice, in Me: "Not now" leaves it off, then they turn it on.
    await meSays(device, "Off");
    await press(twoStepLine(device));
    await codeScreen(device, "Set up two-step sign-in");
    await press(device.getByRole("link", { name: "Not now" }));
    await expect(device).toHaveURL(/\/me$/);
    await expect(twoStepLine(device)).toHaveText("Two-step sign-inOff");
    let adminKey = await turnOnFromMe(device, press);
    await device.screenshot({ path: info.outputPath("an-admins-me.png") });

    // From then on each sign-in asks for the code: nothing opens before it, and it lands where it was going.
    await device.context().clearCookies();
    await enterPassword(device, ADMIN.email, password, { next: "/tasks/all", press });
    await expect(device).toHaveURL(/\/second-step\?next=%2Ftasks%2Fall$/);
    await codeScreen(device, "Enter your code");
    await device.screenshot({ path: info.outputPath("enter-your-code.png") });
    const beside = await device.context().newPage();
    await beside.goto("/today");
    await expect(beside).toHaveURL(/\/second-step$/);
    await beside.close();
    await codeBox(device).fill(codeFrom(adminKey));
    await nextStep(device, "Continue");
    await expect(device).toHaveURL(/\/tasks\/all$/);

    // A forgotten password: the code before a new one. The link is made here, so nothing is emailed.
    const { data: link, error } = await service.auth.admin.generateLink({
      type: "recovery",
      email: ADMIN.email,
    });
    expect(error).toBeNull();
    const forgot = await newDevice();
    await forgot.goto(`/auth/confirm?token_hash=${link.properties?.hashed_token}&type=recovery`);
    await press(forgot.getByRole("button", { name: "Continue to MaxOff" }));
    await expect(forgot).toHaveURL(/\/second-step\?next=%2Fset-password$/);
    await codeScreen(forgot, "Enter your code");
    await codeBox(forgot).fill(codeFrom(adminKey));
    await nextStep(forgot, "Continue");
    password = randomBytes(18).toString("base64url");
    await chooseNewPassword(forgot, password, press);
    await expect(forgot).toHaveURL(/\/today$/);

    // A lost phone: the Owner resets it. That person is out everywhere, and a password is enough until it is
    // on again.
    await open(page, `/people/${adminId}`);
    await press(page.getByRole("button", { name: `Actions for ${ADMIN.name}` }));
    await press(page.getByRole("menuitem", { name: "Reset two-step sign-in" }));
    const reset = page.getByRole("alertdialog", {
      name: `Reset ${ADMIN.name}'s two-step sign-in?`,
    });
    await page.screenshot({ path: info.outputPath("reset.png") });
    await press(reset.getByRole("button", { name: "Reset" }));
    await expect(page.getByText("Two-step sign-in is reset")).toBeVisible();
    await device.goto("/today");
    await expect(device).toHaveURL(/\/login/);
    await enterPassword(device, ADMIN.email, password, { press });
    await expect(device).toHaveURL(/\/today$/);
    await meSays(device, "Off");
    adminKey = await turnOnFromMe(device, press);

    // The Admin turns it off in Me, with a code: a password is enough. Then on again.
    await press(twoStepLine(device));
    const own = device.getByRole("dialog", { name: "Turn off two-step sign-in?" });
    await expect(own).toContainText("Then only your password signs you in.");
    await device.screenshot({ path: info.outputPath("an-admin-turns-it-off.png") });
    await codeBox(device).fill(codeFrom(adminKey));
    await press(own.getByRole("button", { name: "Turn off" }));
    await expect(own).toHaveCount(0);
    await expect(twoStepLine(device)).toHaveText("Two-step sign-inOff");
    await stepBackLanded(device);
    await device.context().clearCookies();
    await enterPassword(device, ADMIN.email, password, { press });
    await expect(device).toHaveURL(/\/today$/);
    await meSays(device, "Off");
    await turnOnFromMe(device, press);

    // The Owner turns it off, with a code: a password is enough for everybody.
    await open(page, "/settings/sign-in");
    await press(twoStepButton(page));
    const off = page.getByRole("dialog", { name: "Turn off two-step sign-in?" });
    await codeBox(page).fill(codeFrom(ownerKey));
    await press(off.getByRole("button", { name: "Turn off" }));
    await expect(off).toHaveCount(0);
    await expect(twoStepStatus(page)).toHaveText("· Off");
    await device.context().clearCookies();
    await enterPassword(device, ADMIN.email, password, { press });
    await expect(device).toHaveURL(/\/today$/);

    // Made Crew, they are never asked again: the code they kept goes too.
    expect(await appsOf(adminId)).toHaveLength(1);
    await open(page, `/people/${adminId}`);
    await press(page.getByRole("button", { name: `Actions for ${ADMIN.name}` }));
    await press(page.getByRole("menuitem", { name: "Edit" }));
    await press(page.getByLabel("Role"));
    await press(page.getByRole("option", { name: ROLE_LABELS.staff }));
    await press(page.locator('[data-slot="save-record"]'));
    const change = page.getByRole("alertdialog", { name: "Save these changes?" });
    await expect(change).toContainText(`from ${ROLE_LABELS.admin} to ${ROLE_LABELS.staff}.`);
    await press(change.getByRole("button", { name: "Save" }));
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    expect(await appsOf(adminId)).toHaveLength(0);
  } finally {
    // Every step on its own: one that fails must not keep the next from running.
    const left: string[] = [];
    const step = async (name: string, run: () => PromiseLike<{ error: unknown } | void>) => {
      const failed = await Promise.resolve(run()).then(
        (answer) => answer?.error,
        (thrown: unknown) => thrown,
      );
      if (failed) left.push(name);
    };
    await step("the switch", () =>
      service
        .from("members")
        .update({ second_step_since: null })
        .not("second_step_since", "is", null),
    );
    await step("the Owner's authenticator", () => removeApp(owner.id));
    await step("the walk's Admin's authenticator", () => removeApp(adminId));
    await step("the walk's Admin", () =>
      owner.call("member_deactivate", { member_id: adminId, reason: "The walk is over" }),
    );
    // Soft: said beside what went wrong in the walk itself, never in its place.
    expect.soft(left, "put back as it was").toEqual([]);
  }
});

type Service = ReturnType<typeof stagingClients>["service"];
type Caller = Awaited<ReturnType<typeof caller>>;

/** The walk's own Admin, signed up and active, with this password. */
async function walkAdmin(service: Service, owner: Caller, password: string): Promise<string> {
  const { data: rows } = await service
    .from("members")
    .select("id, status")
    .eq("email", ADMIN.email);
  const known = rows?.[0];
  if (known) {
    const { error } = await service.auth.admin.updateUserById(known.id, { password });
    if (error) throw new Error(`the walk's Admin has no sign-in: ${error.message}`);
    // The last walk ended with them as Crew.
    await service.from("members").update({ role: "admin" }).eq("id", known.id);
    if (known.status === "deactivated") {
      await owner.call("member_reactivate", { member_id: known.id });
    }
    return known.id as string;
  }
  // Confirmed here, so no email is sent.
  const { data, error } = await service.auth.admin.createUser({
    email: ADMIN.email,
    password,
    email_confirm: true,
  });
  if (error) throw new Error(`the walk's Admin was not made: ${error.message}`);
  await owner.call("member_invite", {
    user_id: data.user.id,
    email: ADMIN.email,
    full_name: ADMIN.name,
    role: "admin",
  });
  const { anon } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  await anon.auth.signInWithPassword({ email: ADMIN.email, password });
  const accepted = await anon.rpc("member_accept_invite");
  if (accepted.error) throw new Error(`the walk's Admin did not join: ${accepted.error.message}`);
  // Their sign-in lands on Today, not on a new joiner's welcome.
  await service.from("member_onboarding").delete().eq("member_id", data.user.id);
  await anon.auth.signOut();
  return data.user.id;
}

/** The walk's member as the database sees them: this browser's own session, read when it is used. */
async function caller(page: Page) {
  const session = async () => {
    const parts = (await page.context().cookies())
      .filter((cookie) => /^sb-.*-auth-token(\.\d+)?$/.test(cookie.name))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
      .map((cookie) => decodeURIComponent(cookie.value))
      .join("");
    return JSON.parse(Buffer.from(parts.replace(/^base64-/, ""), "base64url").toString("utf8")) as {
      access_token: string;
      user: { id: string };
    };
  };
  return {
    id: (await session()).user.id,
    call: async (name: string, args: Record<string, unknown>): Promise<void> => {
      const answer = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: {
          apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
          authorization: `Bearer ${(await session()).access_token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(args),
      });
      expect(answer.ok, `${name} answered ${answer.status}`).toBe(true);
    },
  };
}
