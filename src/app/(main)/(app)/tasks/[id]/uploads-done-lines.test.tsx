import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DoneLines } from "./uploads-done-lines";

/** What the Mark done window says of the files (WORKFLOWS §5C, §5D). */
const said = (more: Partial<ComponentProps<typeof DoneLines>>) =>
  renderToStaticMarkup(
    <DoneLines
      whose={{ taskId: "t", version: 1, viewerId: "me", onBehalfOf: null }}
      waits={[]}
      copying={false}
      short={[]}
      behind={0}
      behindKeys={[]}
      sending={false}
      count="2 files"
      size="1.1 GB"
      {...more}
    />,
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const UPLOADING = "You're still uploading 1 file. Wait for it, or leave it out.";
const COPYING = "Shoot day 1 is still copying. Wait for it, or leave it out.";

describe("Mark done's lines about the files", () => {
  it("all in: how many, how much, and that all of it is in Drive", () => {
    expect(said({})).toBe("2 files 1.1 GB · all in Drive");
  });

  it("a file still uploading: what is in is counted all the same, never as all of it", () => {
    expect(said({ waits: [UPLOADING] }).replace("&#x27;", "'")).toBe(`${UPLOADING} 2 files 1.1 GB`);
  });

  it("a pasted link still copying: only that it is waited for, as nobody knows yet what goes in", () => {
    expect(said({ waits: [COPYING], copying: true })).toBe(COPYING);
    expect(said({ waits: [UPLOADING, COPYING], copying: true })).not.toContain("2 files");
  });
});
