import { describe, expect, it } from "vitest";

import { openParts, withPart } from "./open-parts";

/** The folded parts of a screen that are open, kept in its address (22 Dec 2026). */
describe("open-parts", () => {
  it("reads the parts an address names", () => {
    expect(openParts(new URLSearchParams("all=leave,tasks"))).toEqual(["leave", "tasks"]);
    expect(openParts(new URLSearchParams(""))).toEqual([]);
    expect(openParts(new URLSearchParams("all="))).toEqual([]);
  });

  it("opens a part once, and keeps the rest of the address", () => {
    expect(withPart("/today", "attention")).toBe("/today?all=attention");
    expect(withPart("/approvals?all=leave", "tasks")).toBe("/approvals?all=leave,tasks");
    expect(withPart("/approvals?all=leave", "leave")).toBe("/approvals?all=leave");
    expect(withPart("/approvals?x=1#early-leave", "leave")).toBe(
      "/approvals?x=1&all=leave#early-leave",
    );
  });

  it("folds one again: with none open the address is the screen's own", () => {
    expect(withPart("/approvals?all=leave,tasks", "leave", false)).toBe("/approvals?all=tasks");
    expect(withPart("/today?all=attention", "attention", false)).toBe("/today");
    expect(withPart("/today", "attention", false)).toBe("/today");
  });
});
