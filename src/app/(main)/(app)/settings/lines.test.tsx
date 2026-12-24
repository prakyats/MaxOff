import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SETTINGS_SECTIONS } from "@/core/ui/shell/nav";

import type { SettingsLine } from "./line-words";
import { type Lines, SettingLine } from "./lines";

vi.mock("server-only", () => ({}));

/** Which lines are amber is `line-words.test.ts`; here, that a line that needs somebody is drawn so. */
const drive = SETTINGS_SECTIONS.find((section) => section.key === "drive")!;
const draw = async (line: SettingsLine | null) =>
  renderToStaticMarkup(
    await SettingLine({
      lines: Promise.resolve(line ? { drive: line } : null) as Lines,
      section: drive,
    }),
  );

describe("SettingLine", () => {
  it("is amber when somebody must act, and quiet otherwise", async () => {
    const amber = await draw({ text: "Needs reconnecting", needs: true });
    expect(amber).toContain("Needs reconnecting");
    expect(amber).toContain("data-needs");
    expect(amber).toContain("text-attention");
    const quiet = await draw({ text: "1.2 TB free of 2 TB", needs: false });
    expect(quiet).not.toContain("data-needs");
    expect(quiet).not.toContain("text-attention");
  });

  it("keeps the last words apart, to go out of sight whole", async () => {
    const html = await draw({ text: "2 can’t be reached", more: " today", needs: true });
    expect(html).toContain("flex-wrap");
    expect(html).toContain('<span class="whitespace-pre"> today</span>');
  });

  it("says what the section holds when the read failed", async () => {
    expect(await draw(null)).toBe(drive.description.replace(/'/g, "&#x27;"));
  });
});
