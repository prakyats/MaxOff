import { describe, expect, it } from "vitest";

import { advisoriesOf, gate } from "../scripts/lib/audit-gate.mjs";

/** The dependency-audit gate (v7.5): what fails `pnpm audit:gate`. */
const advisory = (id: string, severity: string, module = "next") => ({
  id,
  module,
  severity,
  title: `Title ${id}`,
  patched: ">=1.0.1",
  url: `https://github.com/advisories/${id}`,
});

describe("gate", () => {
  it("fails on a critical advisory the allowlist does not name", () => {
    const result = gate([advisory("GHSA-a", "critical")], [], "2026-11-26");
    expect(result.ok).toBe(false);
    expect(result.failing.map((a) => a.id)).toEqual(["GHSA-a"]);
  });

  it("names a high one the allowlist does not, and fails on none", () => {
    const allowlist = [{ id: "GHSA-c", module: "next", expires: "2026-12-10", reason: "no" }];
    const found = [
      advisory("GHSA-b", "high"),
      advisory("GHSA-c", "high"),
      advisory("GHSA-d", "moderate"),
    ];
    const result = gate(found, allowlist, "2026-11-26");
    expect(result.ok).toBe(true);
    expect(result.named.map((a) => a.id)).toEqual(["GHSA-b"]);
  });

  it("lets an allowlisted critical through until its expiry, then fails", () => {
    const allowlist = [{ id: "GHSA-a", module: "next", expires: "2026-12-10", reason: "v2.0.1" }];
    expect(gate([advisory("GHSA-a", "critical")], allowlist, "2026-12-10").ok).toBe(true);
    const late = gate([advisory("GHSA-a", "critical")], allowlist, "2026-12-11");
    expect(late.ok).toBe(false);
    expect(late.expired.map((entry) => entry.id)).toEqual(["GHSA-a"]);
  });

  it("reports an entry that no longer matches anything, without failing", () => {
    const allowlist = [{ id: "GHSA-gone", module: "next", expires: "2026-12-10", reason: "fixed" }];
    const result = gate([], allowlist, "2026-11-26");
    expect(result.ok).toBe(true);
    expect(result.stale.map((entry) => entry.id)).toEqual(["GHSA-gone"]);
  });
});

describe("advisoriesOf", () => {
  it("reads pnpm audit's JSON by the GitHub id", () => {
    const report = {
      advisories: {
        "1": {
          github_advisory_id: "GHSA-c",
          module_name: "next",
          severity: "critical",
          title: "T",
          patched_versions: ">=16.4.1",
          url: "u",
        },
      },
    };
    expect(advisoriesOf(report)).toEqual([
      {
        id: "GHSA-c",
        module: "next",
        severity: "critical",
        title: "T",
        patched: ">=16.4.1",
        url: "u",
      },
    ]);
    expect(advisoriesOf({})).toEqual([]);
  });
});
