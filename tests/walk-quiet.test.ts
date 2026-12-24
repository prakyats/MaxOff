import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";

import type { TestCase, TestResult, TestStep } from "@playwright/test/reporter";
import { afterEach, describe, expect, it, vi } from "vitest";

import WalkReporter, { clean, own } from "../e2e/walks/reporter";

const WALKS = join(process.cwd(), "e2e", "walks");
const walks = readdirSync(WALKS).filter((file) => file.endsWith(".ts"));

/** A run's log and files are for anyone to read: a walk leaves its log alone, and the log quotes no page. */
describe("a walk leaves nothing behind (playwright.walk.config.ts)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const configOf = async () => {
    vi.stubEnv("WALK", "smoke");
    vi.resetModules();
    return (await import("../playwright.walk.config")).default;
  };

  it("no report, no picture, no recording, nothing of git", async () => {
    const config = await configOf();
    expect(config.reporter).toEqual([["./e2e/walks/reporter.ts"]]);
    expect(config.captureGitInfo).toEqual({ commit: false, diff: false });
    for (const use of [config.use, ...(config.projects ?? []).map((project) => project.use)]) {
      expect(use?.screenshot ?? "off").toBe("off");
      expect(use?.trace ?? "off").toBe("off");
      expect(use?.video ?? "off").toBe("off");
    }
  });

  it.each([
    ["on a runner", "/home/runner/work/_temp", "/home/runner/work/_temp/walk"],
    ["on a machine", undefined, join(tmpdir(), "walk")],
  ])("%s, a test's own files stay out of the working folder", async (_, temp, folder) => {
    vi.stubEnv("RUNNER_TEMP", temp);
    const { outputDir = "", projects = [] } = await configOf();
    expect(outputDir).toBe(folder);
    expect(isAbsolute(outputDir)).toBe(true);
    expect(relative(process.cwd(), outputDir).startsWith("..")).toBe(true);
    for (const project of projects) expect(project.outputDir).toBeUndefined();
  });

  it.each(walks)("%s writes only where the test may", (file) => {
    const text = readFileSync(join(WALKS, file), "utf8");
    for (const [, path] of text.matchAll(/\bpath: ([^\n]+?)(?:,| \})/g)) {
      if (/\.png/.test(path!)) expect(path).toMatch(/^info\.outputPath\(/);
    }
    // The sign-in's cookies are the one file of its own (git-ignored, never uploaded).
    if (file !== "sign-in.ts") expect(text).not.toMatch(/writeFileSync|createWriteStream|saveAs\(/);
    expect(text).not.toMatch(/test-results|walk-report/);
  });
});

describe("a walk's log (e2e/walks/reporter.ts)", () => {
  afterEach(() => vi.restoreAllMocks());

  const PRIVATE = [
    "ravi.kumar+1@studio.co.in",
    "+91 98450 12345",
    "+91-9845012345",
    "98450 12345",
    "9845012345",
    "203.0.113.7",
    "₹12,500",
  ];

  it.each(PRIVATE)("never %s, whoever wrote the line", (value) => {
    expect(own(`walk [laptop] seen: ${value} there`)).toBe("walk [laptop] seen: [scrubbed] there");
    expect(clean(`Fill "${value}" of ${value}`)).not.toContain(value);
  });

  it("the walk's own line keeps its counts and days", () => {
    for (const line of [
      'quick tabs: {"late":3}',
      "the walk's day: 2026-12-24",
      "12 of 30 at 10:30",
    ])
      expect(own(line)).toBe(line);
    // The runner must hear the whole of what it hides.
    expect(own("::add-mask::98450 12345")).toBe("::add-mask::98450 12345");
  });

  it("a failed test says the step and the line, and nothing the page showed", () => {
    let said = "";
    vi.spyOn(process.stdout, "write").mockImplementation((text) => {
      said += String(text);
      return true;
    });
    const message =
      'Error: expect(locator).toHaveText(expected) failed\n\nReceived: "Ravi Kumar ravi@example.com"\n- link "Ravi Kumar"';
    const at = { file: join(process.cwd(), "e2e/walks/smoke.walk.ts"), line: 12, column: 3 };
    const step = {
      title: 'Expect "toHaveText"',
      category: "expect",
      error: { message },
      steps: [],
      location: at,
    } as unknown as TestStep;
    const test = {
      title: "opens",
      expectedStatus: "passed",
      location: { ...at, line: 5 },
      parent: { project: () => ({ name: "laptop" }) },
    } as unknown as TestCase;
    const result = {
      status: "failed",
      duration: 1200,
      steps: [step],
      error: { message, location: at },
      errors: [{ message }],
    } as unknown as TestResult;
    const reporter = new WalkReporter();
    reporter.onTestEnd(test, result);
    reporter.onError({ message: "sign-in as ravi@example.com failed" });
    expect(said).toContain("✘  [laptop] › e2e/walks/smoke.walk.ts:5 › opens (1.2s)");
    expect(said).toContain("stopped at: Expect toHaveText");
    expect(said).toContain("e2e/walks/smoke.walk.ts:12");
    expect(said).not.toMatch(/Ravi|ravi|Received/);
  });
});
