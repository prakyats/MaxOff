import { redirect, RedirectType } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Two-step sign-in's actions (v7.5, ADR-0019): who may take each, that the code always comes first, and
 * where each ends. The database's own answers are pgTAP 207 and 208's, the whole way through a browser
 * `e2e/two-step.spec.ts`'s.
 */

vi.mock("server-only", () => ({}));

/** What happened, in order. */
const log: string[] = [];
const state = { current: { kind: "none" } as Record<string, unknown> };
const signIn = { recorded: "admin" as string | null, status: null as unknown };
/** The caller's own row: whether it is on for them, and whether an Admin may turn it on (the Owner has it on). */
const own = { on: false, offered: true };
type AuthError = { name?: string; code?: string; __isAuthError?: true; message?: string };
const auth = {
  apps: [] as { id: string; factor_type: string; status: string; created_at: string }[],
  listError: null as AuthError | null,
  codeError: null as AuthError | null,
  /** What Auth says to a code of one key, once each; then `codeError`. */
  codeErrors: {} as Record<string, AuthError[]>,
  enrolError: null as AuthError | null,
  removeError: null as AuthError | null,
  names: [] as string[],
};

vi.mock("next/cache", () => ({ revalidatePath: () => log.push("screens re-read") }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({}) }));
vi.mock("@/core/db/server", () => ({
  createServerSupabase: async () => ({
    rpc: async (name: string, args: { p_on: boolean }) => {
      log.push(`${name}(${args.p_on})`);
      return { error: null };
    },
    auth: {
      mfa: {
        listFactors: async () =>
          auth.listError
            ? { data: null, error: auth.listError }
            : { data: { all: auth.apps }, error: null },
        unenroll: async ({ factorId }: { factorId: string }) => {
          log.push(`removed ${factorId}`);
          return { error: auth.removeError };
        },
        enroll: async ({ issuer, friendlyName }: { issuer: string; friendlyName: string }) => {
          log.push(`added for ${issuer}`);
          auth.names.push(friendlyName);
          return auth.enrolError
            ? { data: null, error: auth.enrolError }
            : {
                data: { id: NEW, totp: { qr_code: "qr", secret: "KEY", uri: "otpauth://x" } },
                error: null,
              };
        },
        challengeAndVerify: async ({ factorId, code }: { factorId: string; code: string }) => {
          log.push(`code ${code} for ${factorId}`);
          return { error: auth.codeErrors[factorId]?.shift() ?? auth.codeError };
        },
      },
    },
  }),
}));
vi.mock("./server", () => ({
  getSessionState: async () => state.current,
  leaveEndedSession: async () => {
    log.push("signed out here");
    redirect("/login", RedirectType.replace);
  },
}));
vi.mock("./record-sign-in", () => ({
  recordSignIn: async () => {
    log.push("recorded");
    return signIn.recorded;
  },
  landingFor: async (role: string, next?: string) => next ?? `/home-of-${role}`,
}));
vi.mock("./sign-in-status", () => ({
  readOwnTwoStep: async () => ({ ...own }),
}));
vi.mock("@/core/errors/refusals", () => ({ noteRefusal: async () => undefined }));

const { startSecondStepSetup, turnOffTwoStep, verifySecondStep } =
  await import("./second-step-actions");

/** Two set-ups not finished: the one on the screen, and an earlier one. */
const NEW = "3f2b8c1e-6d1a-4c5e-9a7b-0f4d2e6c8a10";
const OLDER = "9c7e4a52-1b3d-4f60-8e21-5a9d7c3b6f04";
const at = (minute: number) => `2026-12-23T10:0${minute}:00Z`;
const APP = { id: "app", factor_type: "totp", status: "verified", created_at: at(0) };
const NEW_APP = { id: NEW, factor_type: "totp", status: "unverified", created_at: at(3) };
const OLDER_APP = { id: OLDER, factor_type: "totp", status: "unverified", created_at: at(2) };
const OLDEST_APP = { ...OLDER_APP, id: "oldest", created_at: at(1) };
const WRONG: AuthError = { __isAuthError: true, code: "mfa_verification_failed", message: "x" };
const GONE: AuthError = { __isAuthError: true, code: "mfa_factor_not_found", message: "x" };
const member = (role: string) => ({ kind: "member", member: { id: "m", role } });
const owed = (role = "admin") => ({ kind: "owed", userId: "m", role, code: true });
const goesTo = (path: string) => ({
  digest: expect.stringContaining(`;replace;${path};`) as string,
});

beforeEach(() => {
  log.length = 0;
  state.current = { kind: "none" };
  signIn.recorded = "admin";
  Object.assign(own, { on: false, offered: true });
  Object.assign(auth, {
    apps: [APP],
    listError: null,
    codeError: null,
    codeErrors: {},
    enrolError: null,
    removeError: null,
    names: [],
  });
});

describe("setting the app up", () => {
  it("is for a sign-in that owes a code, for the Owner, and for an Admin who may choose it", async () => {
    auth.apps = [];
    for (const who of [owed(), owed("owner"), member("owner"), member("admin")]) {
      log.length = 0;
      state.current = who;
      await expect(startSecondStepSetup()).resolves.toEqual({
        ok: true,
        data: { id: NEW, qrCode: "qr", secret: "KEY", uri: "otpauth://x" },
      });
      expect(log).toEqual(["added for MaxOff (test)"]);
    }
  });

  it("leaves the one started just before, which their app may hold; the oldest gives way", async () => {
    state.current = owed();
    auth.apps = [OLDEST_APP, NEW_APP, OLDER_APP];
    await startSecondStepSetup();
    expect(log).toEqual(["removed oldest", "added for MaxOff (test)"]);
  });

  it("stands when two start at the same moment: a name of its own, and one already gone is removed", async () => {
    state.current = owed();
    auth.apps = [NEW_APP, OLDER_APP, OLDEST_APP];
    auth.removeError = GONE;
    const both = await Promise.all([startSecondStepSetup(), startSecondStepSetup()]);
    expect(both.map((result) => result.ok)).toEqual([true, true]);
    expect(new Set(auth.names).size).toBe(2);
  });

  it("is refused to anybody else, and to an Admin while the Owner has it off", async () => {
    own.offered = false;
    for (const [who, code] of [
      [member("admin"), "INVALID_STATE"],
      [member("staff"), "FORBIDDEN"],
      [{ kind: "none" }, "UNAUTHENTICATED"],
      [{ kind: "inactive", userId: "m" }, "UNAUTHENTICATED"],
    ] as const) {
      state.current = who;
      await expect(startSecondStepSetup()).resolves.toMatchObject({ ok: false, error: { code } });
    }
    expect(log).toEqual([]);
  });

  it("never replaces an app that is set up", async () => {
    state.current = owed();
    await expect(startSecondStepSetup()).resolves.toMatchObject({ error: { code: "CONFLICT" } });
    expect(log).toEqual([]);
  });

  it("says plainly when apps are switched off for the project", async () => {
    state.current = owed();
    auth.apps = [];
    auth.enrolError = { __isAuthError: true, code: "mfa_totp_enroll_not_enabled", message: "x" };
    const result = await startSecondStepSetup();
    expect(result.ok ? "" : result.error.message).toContain("switched off in Supabase");
  });
});

describe("the code", () => {
  it("makes a sign-in that owed it one: recorded, and on to where it was going", async () => {
    state.current = owed();
    await expect(verifySecondStep({ code: "123 456", next: "/tasks/1" })).rejects.toMatchObject(
      goesTo("/tasks/1"),
    );
    expect(log).toEqual(["code 123456 for app", "recorded"]);
    await expect(verifySecondStep({ code: "123456" })).rejects.toMatchObject(
      goesTo("/home-of-admin"),
    );
  });

  it("is of the key on the screen while the app is being set up", async () => {
    state.current = owed();
    auth.apps = [OLDER_APP, NEW_APP];
    await expect(verifySecondStep({ code: "123456", setupId: NEW })).rejects.toMatchObject(
      goesTo("/home-of-admin"),
    );
    expect(log).toEqual([`code 123456 for ${NEW}`, "recorded"]);
  });

  it("or of the one started before it: a phone loads MaxOff again on the way back from the app", async () => {
    state.current = owed();
    auth.apps = [OLDEST_APP, OLDER_APP, NEW_APP];
    auth.codeErrors = { [NEW]: [WRONG] };
    await expect(verifySecondStep({ code: "123456", setupId: NEW })).rejects.toMatchObject(
      goesTo("/home-of-admin"),
    );
    expect(log).toEqual([`code 123456 for ${NEW}`, `code 123456 for ${OLDER}`, "recorded"]);
  });

  it("wrong for all of them, it says what the app may still hold", async () => {
    state.current = owed();
    auth.apps = [OLDER_APP, NEW_APP];
    auth.codeError = WRONG;
    const result = await verifySecondStep({ code: "123456", setupId: NEW });
    expect(result.ok ? null : result.error.fieldErrors?.code?.[0]).toContain("in your app already");
  });

  it("says when the key on the screen is gone, so the screen fetches a new one", async () => {
    state.current = owed();
    auth.codeError = WRONG;
    // Let go before the code, with an older one that does not fit; or just as it was sent.
    for (const [apps, codeErrors] of [
      [[OLDER_APP], {}],
      [[], {}],
      [[NEW_APP], { [NEW]: [GONE] }],
    ] as const) {
      Object.assign(auth, { apps, codeErrors });
      const result = await verifySecondStep({ code: "123456", setupId: NEW });
      expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
      expect(result.ok ? "" : result.error.message).toContain("run out");
    }
    expect(log).not.toContain("recorded");
  });

  it("is asked again when Auth saw its two calls come from two addresses, a few times", async () => {
    const TWO: AuthError = { __isAuthError: true, code: "mfa_ip_address_mismatch", message: "x" };
    state.current = owed();
    auth.codeErrors = { app: [TWO, TWO] };
    await expect(verifySecondStep({ code: "123456" })).rejects.toMatchObject(
      goesTo("/home-of-admin"),
    );
    expect(log.filter((line) => line.startsWith("code"))).toHaveLength(3);
    log.length = 0;
    auth.codeError = TWO;
    await expect(verifySecondStep({ code: "123456" })).resolves.toMatchObject({ ok: false });
    expect(log).toHaveLength(4);
  });

  it("changes nothing when it is wrong, and says so beside it", async () => {
    auth.codeError = { __isAuthError: true, code: "mfa_verification_failed", message: "x" };
    for (const [who, input] of [
      [owed(), {}],
      [member("owner"), { turnOn: true }],
    ] as const) {
      log.length = 0;
      state.current = who;
      const result = await verifySecondStep({ code: "123456", ...input });
      expect(result.ok ? null : result.error.fieldErrors?.code?.[0]).toContain("didn't work");
      expect(log).toEqual(["code 123456 for app"]);
    }
  });

  it("asks for six digits before it asks Auth", async () => {
    state.current = owed();
    for (const code of ["", "12345", "1234567", "abcdef"]) {
      await expect(verifySecondStep({ code })).resolves.toMatchObject({
        error: { code: "VALIDATION" },
      });
    }
    expect(log).toEqual([]);
  });

  it("turns two-step sign-in on, once it has passed: the Owner's switch, an Admin's own", async () => {
    state.current = member("owner");
    await expect(verifySecondStep({ code: "123456", turnOn: true })).rejects.toMatchObject(
      goesTo("/settings/sign-in"),
    );
    expect(log).toEqual(["code 123456 for app", "second_step_switch(true)", "screens re-read"]);
    log.length = 0;
    state.current = member("admin");
    await expect(verifySecondStep({ code: "123456", turnOn: true })).rejects.toMatchObject(
      goesTo("/me"),
    );
    expect(log).toEqual(["code 123456 for app", "second_step_choose(true)", "screens re-read"]);
  });

  it("turns it on for nobody else, nor for an Admin while the Owner has it off, and asks for no code", async () => {
    own.offered = false;
    for (const [who, code] of [
      [member("admin"), "INVALID_STATE"],
      [member("staff"), "FORBIDDEN"],
      [owed(), "FORBIDDEN"],
      [owed("owner"), "FORBIDDEN"],
    ] as const) {
      state.current = who;
      await expect(verifySecondStep({ code: "123456", turnOn: true })).resolves.toMatchObject({
        error: { code },
      });
    }
    expect(log).toEqual([]);
  });

  it("goes back to a new password for somebody who has an app", async () => {
    state.current = member("staff");
    await expect(verifySecondStep({ code: "123456", next: "/set-password" })).rejects.toMatchObject(
      goesTo("/set-password"),
    );
    expect(log).toEqual(["code 123456 for app"]);
  });

  it("records the sign-in of somebody whose code the Owner stopped asking for meanwhile", async () => {
    state.current = member("admin");
    await expect(
      verifySecondStep({ code: "123456", signIn: true, next: "/tasks" }),
    ).rejects.toMatchObject(goesTo("/tasks"));
    expect(log).toEqual(["code 123456 for app", "recorded"]);
  });

  it("asks for none from somebody made Crew while they stood there: they go on", async () => {
    state.current = member("staff");
    signIn.recorded = "staff";
    auth.apps = [];
    await expect(verifySecondStep({ code: "123456", signIn: true })).rejects.toMatchObject(
      goesTo("/home-of-staff"),
    );
    expect(log).toEqual(["recorded"]);
    await expect(verifySecondStep({ code: "123456", next: "/set-password" })).rejects.toMatchObject(
      goesTo("/set-password"),
    );
    expect(log).toEqual(["recorded"]);
  });

  it("signs out a session Auth has ended, in place of an error", async () => {
    state.current = owed();
    auth.listError = { __isAuthError: true, name: "AuthSessionMissingError", message: "x" };
    await expect(verifySecondStep({ code: "123456" })).rejects.toMatchObject(goesTo("/login"));
    state.current = { kind: "ended", userId: "m" };
    for (const tap of [
      () => startSecondStepSetup(),
      () => verifySecondStep({ code: "123456" }),
      () => turnOffTwoStep({ code: "123456" }),
    ]) {
      await expect(tap()).rejects.toMatchObject(goesTo("/login"));
    }
    expect(log).toEqual(Array(4).fill("signed out here"));
  });

  it("lets nobody in when the database still sees none", async () => {
    state.current = owed();
    signIn.recorded = null;
    await expect(verifySecondStep({ code: "123456" })).resolves.toMatchObject({
      error: { code: "UNAUTHENTICATED" },
    });
  });
});

describe("turning it off", () => {
  it("takes a code first: the Owner's switch, an Admin's own", async () => {
    for (const [role, asked] of [
      ["owner", "second_step_switch(false)"],
      ["admin", "second_step_choose(false)"],
    ] as const) {
      log.length = 0;
      state.current = member(role);
      await expect(turnOffTwoStep({ code: "123456" })).resolves.toEqual({ ok: true, data: null });
      expect(log).toEqual(["code 123456 for app", asked, "screens re-read"]);
    }
  });

  it("is off already when the answer was lost, or another tab was first", async () => {
    auth.apps = [];
    state.current = member("admin");
    await expect(turnOffTwoStep({ code: "123456" })).resolves.toEqual({ ok: true, data: null });
    expect(log).toEqual(["screens re-read"]);
    // On, and with no app: never off without a code.
    own.on = true;
    await expect(turnOffTwoStep({ code: "123456" })).resolves.toMatchObject({
      error: { code: "CONFLICT" },
    });
    expect(log).toHaveLength(1);
  });

  it("changes nothing on a wrong one, or for anybody else", async () => {
    auth.codeError = { __isAuthError: true, code: "mfa_verification_failed", message: "x" };
    for (const role of ["owner", "admin"]) {
      log.length = 0;
      state.current = member(role);
      await expect(turnOffTwoStep({ code: "123456" })).resolves.toMatchObject({
        error: { code: "VALIDATION" },
      });
      expect(log).toEqual(["code 123456 for app"]);
    }
    for (const [who, code] of [
      [member("staff"), "FORBIDDEN"],
      [owed("owner"), "UNAUTHENTICATED"],
    ] as const) {
      state.current = who;
      await expect(turnOffTwoStep({ code: "123456" })).resolves.toMatchObject({ error: { code } });
    }
    expect(log).toHaveLength(1);
  });
});
