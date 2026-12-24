import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SIGNED_OUT_ANSWER, unlessSignedOut } from "./signed-out";

describe("unlessSignedOut (v7.5)", () => {
  it("gives the answer, null when signed out, and leaves anything else to the caller", async () => {
    await expect(unlessSignedOut(Promise.resolve({ ok: true }))).resolves.toEqual({ ok: true });
    await expect(unlessSignedOut(Promise.reject(new Error(SIGNED_OUT_ANSWER)))).resolves.toBeNull();
    const other = new Error("Failed to fetch");
    await expect(unlessSignedOut(Promise.reject(other))).rejects.toBe(other);
  });
});

/**
 * React puts the error page in the screen's place for what an action throws in a transition, in
 * `useActionState` or as a form's `action`, and what was typed goes with it. `useAction` keeps the
 * screen; a file that uses one of these itself is named here, with why its screen stays too.
 */
const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REACTS_OWN =
  /\b(?:useTransition|startTransition|useActionState|useOptimistic|useFormState)\b|<form\b[^>]*\saction=|\bformAction=/;
const KEEPS_ITS_SCREEN: Readonly<Record<string, readonly string[]>> = {
  "it takes a signed-out answer with unlessSignedOut": [
    "core/auth/components/set-password-form.tsx",
    "modules/expenses/components/pay-day-form.tsx",
    "modules/expenses/components/receipt-above-form.tsx",
    "modules/reports/components/client-deliverables.tsx",
    "modules/reports/components/client-month.tsx",
    "modules/settings/components/company-form.tsx",
    "modules/settings/components/thresholds-form.tsx",
    "modules/team/components/use-member-dialogs.tsx",
  ],
  "it moves or re-reads the screen, no action runs in it": [
    "core/ui/composites/try-again.tsx",
    "core/ui/shell/pull-to-refresh.tsx",
    "modules/calendar/components/calendar-screen.tsx",
    "core/ui/composites/read-again.tsx",
    // "Edit task" draws its form beside the tap; its save is the form's own.
    "modules/tasks/components/task-menu.tsx",
  ],
  "its action is for people without a session (page-posts.ts)": [
    "core/auth/components/continue-form.tsx",
    "core/auth/components/forgot-password-form.tsx",
    "core/auth/components/login-form.tsx",
  ],
  "it is useAction, or shows inside one": [
    "core/ui/action/use-action.ts",
    "modules/tasks/components/task-stages.tsx",
  ],
};

describe("an action called outside useAction (source sweep)", () => {
  const read = (file: string) =>
    // Without comments: a doc comment may name what it doesn't use.
    readFileSync(path.join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g, "");

  it("happens only in the files named here, so a new one is thought about", () => {
    const found = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .map((file) => file.split(path.sep).join("/"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => REACTS_OWN.test(read(file)));
    expect(found.sort()).toEqual(Object.values(KEEPS_ITS_SCREEN).flat().sort());
  });

  it("takes a signed-out answer, so the screen and what was typed stay", () => {
    for (const file of KEEPS_ITS_SCREEN["it takes a signed-out answer with unlessSignedOut"] ?? [])
      expect(read(file), file).toContain("unlessSignedOut(");
  });
});
