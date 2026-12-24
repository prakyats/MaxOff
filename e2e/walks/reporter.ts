import { relative } from "node:path";

import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
  TestStep,
} from "@playwright/test/reporter";

import { scrubString } from "../../src/core/observability/scrub";

/**
 * What a walk says in its log: each test, passed or not, and of a failed one the step it stopped at and where.
 * Playwright's own message quotes the page, so it is never printed. A walk keeps no file either
 * (playwright.walk.config.ts): a run's log and files are for anyone to read. `tests/walk-quiet.test.ts`.
 */

/** An email, a phone number, an internet address, an amount. */
const CONTACT: readonly RegExp[] = [
  /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi,
  /\+\d{1,3}[\s-]?\(?\d[\d\s()-]{5,}\d|(?<!\d)\d{5}[\s-]?\d{5}(?!\d)|(?<!\d)\d{3}[\s-]\d{3}[\s-]\d{4}(?!\d)/g,
  /(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])|\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){4,7}/gi,
  /₹\s*\d[\d,.]*/g,
];

/** A line the walk wrote itself: contact details and amounts taken out. A runner's own `::add-mask::` stays whole. */
export const own = (line: string): string =>
  line.startsWith("::add-mask::")
    ? line
    : CONTACT.reduce((left, one) => left.replace(one, "[scrubbed]"), line);

/** The first line of what a step or an error says, as error reports have it: no quoted value, no name. */
export function clean(text: string): string {
  const first = text.replace(/\u001b\[[0-9;]*m/g, "").split("\n")[0] ?? "";
  // The check's own name is code, not a value: Expect "toBeVisible".
  return scrubString(own(first.replace(/^Expect "([\w. ]+)"/, "Expect $1"))).slice(0, 200);
}

/** Where a test failed: the deepest step of each failure of its own, a soft one too. */
export function failedSteps(steps: readonly TestStep[]): TestStep[] {
  return steps
    .filter((step) => step.error !== undefined && step.category !== "hook")
    .flatMap((step) => {
      const deeper = failedSteps(step.steps);
      return deeper.length > 0 ? deeper : [step];
    });
}

export default class WalkReporter implements Reporter {
  private root = process.cwd();
  private count: Record<string, number> = {};

  printsToStdio(): boolean {
    return true;
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.root = config.configFile ? config.configFile.replace(/\/[^/]*$/, "") : this.root;
    this.say(`Running ${suite.allTests().length} tests`);
  }

  onStdOut(chunk: string | Buffer): void {
    for (const line of String(chunk).split("\n")) if (line.trim()) this.say(own(line));
  }

  onStdErr(chunk: string | Buffer): void {
    this.onStdOut(chunk);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const passed = result.status === test.expectedStatus;
    const outcome = result.status === "skipped" ? "skipped" : passed ? "passed" : "failed";
    this.count[outcome] = (this.count[outcome] ?? 0) + 1;
    const mark = { skipped: "-", passed: "✓", failed: "✘" }[outcome];
    const where = `[${test.parent.project()?.name ?? ""}] › ${relative(this.root, test.location.file)}:${test.location.line}`;
    this.say(`  ${mark}  ${where} › ${test.title} (${(result.duration / 1000).toFixed(1)}s)`);
    if (outcome !== "failed") return;
    const steps = failedSteps(result.steps);
    for (const { title, location } of steps.length > 0
      ? steps
      : [{ title: result.status, location: result.error?.location }]) {
      this.say(`       stopped at: ${clean(title)}`);
      if (location) this.say(`       ${relative(this.root, location.file)}:${location.line}`);
    }
  }

  onError(error: { message?: string }): void {
    this.say(`Error: ${clean(error.message ?? "unknown")}`);
  }

  onEnd(result: FullResult): void {
    for (const [outcome, count] of Object.entries(this.count)) this.say(`  ${count} ${outcome}`);
    this.say(`walk: ${result.status}`);
  }

  private say(line: string): void {
    process.stdout.write(`${line}\n`);
  }
}
