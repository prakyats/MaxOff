import type { Reporter, TestCase, TestResult, TestStep } from "@playwright/test/reporter";

/** A wait longer than this is written down: the default every other run is red at. */
const LONG_MS = 5_000;
const WAITS = new Set(["expect", "pw:api"]);

/**
 * A walk's three lists: what was green, every wait over 5 s with its place and its time, and what never came
 * (one the walk caught and went on from is there too). Titles, places and times only.
 */
export default class SlowWaits implements Reporter {
  private readonly green: string[] = [];
  private readonly slow: string[] = [];
  private readonly red: string[] = [];

  private readonly name = (test: TestCase) => test.titlePath().slice(1).filter(Boolean).join(" › ");

  onStepEnd(test: TestCase, _result: TestResult, step: TestStep): void {
    if (!WAITS.has(step.category) || (step.parent && WAITS.has(step.parent.category))) return;
    if (/^Wait for timeout/.test(step.title)) return;
    if (!step.error && step.duration <= LONG_MS) return;
    const file = step.location?.file.split("/").at(-1);
    const via = step.parent?.category === "test.step" ? ` in "${step.parent.title}"` : "";
    const at = step.startTime.toISOString().slice(11, 19);
    const line = `${(step.duration / 1000).toFixed(1)} s at ${at}, ${file}:${step.location?.line}${via}: ${step.title} | ${this.name(test)}`;
    (step.error ? this.red : this.slow).push(line);
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === "passed")
      this.green.push(`${(result.duration / 1000).toFixed(0)} s | ${this.name(test)}`);
    else if (result.status !== "skipped") this.red.push(`${result.status} | ${this.name(test)}`);
  }

  onEnd(): void {
    const list = (word: string, lines: string[]) =>
      `[list] ${word} ${lines.length}\n${lines.map((line) => `[list]   ${line}\n`).join("")}`;
    process.stdout.write(
      list("green", this.green) + list("slow", this.slow) + list("red", this.red),
    );
  }
}
