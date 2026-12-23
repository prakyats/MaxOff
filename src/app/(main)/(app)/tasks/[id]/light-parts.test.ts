import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * What a task page's screen parts load, with it or right after it, never holds the validation library:
 * zod is the server's (383 KB). The first-load budget doesn't see a part that comes later, and one
 * number taken from a `schemas.ts` was enough to bring all of it to every task opened (22 Dec 2026).
 */
const SRC = resolve(__dirname, "../../../../..");
const PARTS = [
  "app/(main)/(app)/tasks/[id]/uploads-card.tsx",
  "app/(main)/(app)/tasks/[id]/uploads-panel.tsx",
  "app/(main)/(app)/tasks/[id]/uploads-questions.tsx",
  "app/(main)/(app)/tasks/[id]/uploads-window.tsx",
  "modules/handin/components/adding-engine.ts",
  "modules/handin/components/drive-link-taps.ts",
  "modules/tasks/components/task-chat.tsx",
  "modules/tasks/components/task-chat-composer.tsx",
  "modules/tasks/components/task-done-dialog.tsx",
  "modules/tasks/components/task-hold.tsx",
  "modules/tasks/components/task-menu.tsx",
  "modules/tasks/components/task-next-step.tsx",
  "modules/tasks/components/task-remind.tsx",
  "modules/tasks/components/task-stages.tsx",
  "modules/tasks/components/task-view.tsx",
];
const IMPORT = /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)"|^import\s+"([^"]+)"/gm;

function fileOf(from: string, name: string): string | null {
  const base = name.startsWith("@/") ? join(SRC, name.slice(2)) : join(dirname(from), name);
  return (
    [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find(
      (path) => /\.tsx?$/.test(path) && existsSync(path),
    ) ?? null
  );
}

/** The way from a part to zod, file by file; null when there is none. An action's file stays on the server. */
function wayToZod(file: string, seen: Set<string> = new Set()): string[] | null {
  if (seen.has(file)) return null;
  seen.add(file);
  const text = readFileSync(file, "utf8");
  if (/^"use server"/.test(text)) return null;
  for (const [, from, alone] of text.matchAll(IMPORT)) {
    const name = from ?? alone ?? "";
    if (name === "zod" || name.startsWith("zod/")) return [file, name];
    if (!name.startsWith("@/") && !name.startsWith(".")) continue;
    const next = fileOf(file, name);
    const way = next ? wayToZod(next, seen) : null;
    if (way) return [file, ...way];
  }
  return null;
}

describe("the parts of a task page are light", () => {
  it.each(PARTS)("%s never loads the validation library", (part) => {
    const way = wayToZod(join(SRC, part));
    expect(way?.map((step) => step.replace(`${SRC}/`, "")) ?? null).toBeNull();
  });
});
