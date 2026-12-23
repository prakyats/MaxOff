import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { onlyFinished, onlyOpen } from "@/modules/tasks/data/open-tasks";

/**
 * A list of tasks says "open" or "finished" by the dates as well as by the state, or it slows down with
 * every task that was ever finished (`modules/tasks/data/open-tasks.ts`). So a read of `tasks` either
 * names its tasks, or a day, or goes through one of the two helpers.
 */
const src = fileURLToPath(new URL("../src", import.meta.url));
const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(src, file), "utf8") }));

/** Each read of `tasks`: the statement it stands in, from its start to its `;`. */
function readsOf(text: string): string[] {
  return [...text.matchAll(/\.from\(\s*"tasks"\s*\)/g)].map(({ index }) => {
    const start = Math.max(text.lastIndexOf(";", index), text.lastIndexOf("{\n", index));
    return text.slice(start + 1, text.indexOf(";", index));
  });
}
const bounded = (read: string) =>
  /onlyOpen\(|onlyFinished\(/.test(read) ||
  /\.(eq|in)\("id",/.test(read) ||
  (/\.gte\("event_date",/.test(read) && /\.lte\("event_date",/.test(read));

describe("the task lists", () => {
  it("every read of tasks names its tasks, a range of days, or open or finished", () => {
    const reads = files.flatMap(({ file, text }) => readsOf(text).map((read) => ({ file, read })));
    expect(reads.length).toBeGreaterThanOrEqual(12);
    expect(
      reads.filter(({ read }) => !bounded(read)).map(({ file, read }) => `${file}: ${read.trim()}`),
    ).toEqual([]);
  });

  it("would notice one that forgets the dates", () => {
    const forgot = `{\n  const { data } = await supabase.from("tasks").select("id").not("state", "in", "(completed,cancelled)");`;
    expect(readsOf(forgot)).toHaveLength(1);
    expect(readsOf(forgot).every(bounded)).toBe(false);
  });

  /** A builder that writes down what was put on it, and answers itself, as the real one does. */
  function query() {
    const said: unknown[][] = [];
    const self: Record<string, unknown> = {};
    for (const name of ["not", "in", "is", "or"]) {
      self[name] = (...args: unknown[]) => {
        said.push([name, ...args]);
        return self;
      };
    }
    return { self, said };
  }

  it("open: the state, and neither date", () => {
    const { self, said } = query();
    expect(onlyOpen(self as never)).toBe(self);
    expect(said).toEqual([
      ["not", "state", "in", "(completed,cancelled)"],
      ["is", "completed_at", null],
      ["is", "cancelled_at", null],
    ]);
  });

  it("finished: the state, and either date", () => {
    const { self, said } = query();
    expect(onlyFinished(self as never)).toBe(self);
    expect(said).toEqual([
      ["in", "state", ["completed", "cancelled"]],
      ["or", "completed_at.not.is.null,cancelled_at.not.is.null"],
    ]);
  });
});
