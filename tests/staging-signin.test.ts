import { describe, expect, it } from "vitest";

import { assertStagingTarget, PRODUCTION_PROJECT_REF } from "../scripts/lib/staging-signin.mjs";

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
