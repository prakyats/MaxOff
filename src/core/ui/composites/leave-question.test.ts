import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/** `src`, from `src/core/ui/composites`. */
const SRC = path.join(import.meta.dirname, "../../..");

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.includes(".test."))
  .map((file) => ({
    file: file.split(path.sep).join("/"),
    text: readFileSync(path.join(SRC, file), "utf8"),
  }));

/** Each `<Name … />` of a source, up to the end of the element's own tag. */
const elements = (text: string, name: string) =>
  [...text.matchAll(new RegExp(`<${name}\\n[\\s\\S]*?\\n\\s*/?>`, "g"))].map(
    ([element]) => element,
  );

describe("the question over a form that is being left (source sweep)", () => {
  it("is never a commit that waits for a connection: a form can always be closed", () => {
    const waiting = sources.flatMap(({ file, text }) =>
      elements(text, "ConfirmDialog")
        .filter((element) => /Discard/.test(element) && !/^\s*leaves$/m.test(element))
        .map(() => file),
    );
    expect(waiting, "use LeaveQuestion").toEqual([]);
  });

  it("knows whether the form's last send got an answer", () => {
    const asked = sources.filter(({ text }) => elements(text, "LeaveQuestion").length > 0);
    expect(asked.length).toBeGreaterThan(12);
    const unaware = asked
      .filter(({ text }) => !elements(text, "LeaveQuestion").every((e) => /unanswered=/.test(e)))
      .map(({ file }) => file);
    expect(unaware).toEqual([]);
  });
});
