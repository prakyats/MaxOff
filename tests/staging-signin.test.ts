import { describe, expect, it, vi } from "vitest";

import {
  assertStagingTarget,
  endSession,
  PRODUCTION_PROJECT_REF,
  roleSession,
} from "../scripts/lib/staging-signin.mjs";

/** The staging sign-in (staging screenshots and the builder's walk) never reaches production. */
describe("the staging sign-in's target", () => {
  const supabaseUrl = "https://stagingref.supabase.co";
  const base = "https://phase-x-maxoff-staging.pixoraclips.workers.dev";

  it("is a *.workers.dev preview over https, as one of the three roles", () => {
    expect(assertStagingTarget({ base, supabaseUrl, role: "owner" })).toBe(new URL(base).hostname);
    for (const role of ["admin", "staff"]) {
      expect(() => assertStagingTarget({ base, supabaseUrl, role })).not.toThrow();
    }
  });

  it("refuses production's address, plain http and any other host", () => {
    for (const bad of [
      "https://app.maxoff.in",
      "http://phase-x-maxoff-staging.pixoraclips.workers.dev",
      "https://workers.dev.example.com",
    ]) {
      expect(() => assertStagingTarget({ base: bad, supabaseUrl, role: "owner" })).toThrow();
    }
  });

  it("refuses production's Supabase project, a missing one and an unknown role", () => {
    expect(() =>
      assertStagingTarget({
        base,
        supabaseUrl: `https://${PRODUCTION_PROJECT_REF}.supabase.co`,
        role: "owner",
      }),
    ).toThrow(/production/);
    expect(() => assertStagingTarget({ base, supabaseUrl: "", role: "owner" })).toThrow();
    expect(() => assertStagingTarget({ base, supabaseUrl, role: "crew" })).toThrow();
  });
});

/** Supabase as far as the sign-in uses it: the members read, the link, its check and the sign-out. */
function supabase(first: string | null, signOutError: { name: string; message: string } | null) {
  const asked: unknown[] = [];
  const query = {
    select: () => query,
    order: () => query,
    eq: (column: string, value: string) => {
      asked.push(`${column}=${value}`);
      return query;
    },
    limit: async () => ({ data: first ? [{ email: first }] : [], error: null }),
  };
  const generateLink = vi.fn(async ({ email }: { email: string }) => ({
    data: { properties: { hashed_token: `hash of ${email}` } },
    error: null,
  }));
  const signOut = vi.fn(async () => ({ data: null, error: signOutError }));
  const verifyOtp = vi.fn(async ({ token_hash }: { token_hash: string }) => ({
    data: { session: { access_token: `session for ${token_hash}` } },
    error: null,
  }));
  return {
    clients: {
      service: { from: () => query, auth: { admin: { generateLink, signOut } } },
      anon: { auth: { verifyOtp } },
    },
    asked,
    signOut,
  };
}

describe("signing in as a role", () => {
  it("takes the first active member of the role, or the account named", async () => {
    const { clients, asked } = supabase("first@maxoff.local", null);
    expect(await roleSession(clients, "admin")).toEqual({
      access_token: "session for hash of first@maxoff.local",
    });
    expect(asked).toEqual(["role=admin", "status=active"]);
    expect(await roleSession(clients, "admin", "named@maxoff.local")).toEqual({
      access_token: "session for hash of named@maxoff.local",
    });
  });

  it("says which role has nobody", async () => {
    await expect(roleSession(supabase(null, null).clients, "staff")).rejects.toThrow(
      "no active staff",
    );
  });
});

describe("signing out", () => {
  it("ends this one session, or every session of its member", async () => {
    const { clients, signOut } = supabase(null, null);
    await endSession(clients.service, "token");
    await endSession(clients.service, "token", "global");
    expect(signOut.mock.calls).toEqual([
      ["token", "local"],
      ["token", "global"],
    ]);
  });

  it("takes a session that is already gone as ended, and says any other failure", async () => {
    const gone = supabase(null, { name: "AuthSessionMissingError", message: "missing" });
    await expect(endSession(gone.clients.service, "token")).resolves.toBeUndefined();
    const down = supabase(null, { name: "AuthApiError", message: "unavailable" });
    await expect(endSession(down.clients.service, "token")).rejects.toThrow(
      "sign-out failed: unavailable",
    );
  });
});

describe("the walk config", () => {
  it("is its own config, never matched by the suite's projects", async () => {
    const { default: config } = await import("../playwright.config");
    expect(config.testDir).toBe("e2e");
    // The suite matches *.spec.ts and *.setup.ts; a walk is *.walk.ts under e2e/walks.
    for (const project of config.projects ?? []) {
      const match = [project.testMatch ?? /.*\.(spec|test)\.[jt]s$/].flat();
      for (const pattern of match) {
        if (pattern instanceof RegExp) expect(pattern.test("walks/smoke.walk.ts")).toBe(false);
      }
    }
  });
});
