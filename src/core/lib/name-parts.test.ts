import { describe, expect, it } from "vitest";

import { breakableName, splitName } from "./name-parts";

describe("splitName", () => {
  it("keeps the ending of a long name whole", () => {
    expect(splitName("Marigold_stills_graded_carousel_01_to_10.tif")).toEqual({
      head: "Marigold_stills_graded_carousel_",
      tail: "01_to_10.tif",
    });
  });

  it("leaves a short name alone", () => {
    expect(splitName("Launch_reel_v3.mp4")).toBeNull();
    expect(splitName("")).toBeNull();
  });

  it("counts letters, not bytes: an emoji is never cut in half", () => {
    const parts = splitName("🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬.mp4");
    expect(parts!.head + parts!.tail).toBe("🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬🎬.mp4");
    expect(Array.from(parts!.tail)).toHaveLength(12);
  });
});

describe("breakableName", () => {
  it("breaks after _, - and full stops", () => {
    expect(breakableName("wedding_day-one.final_cut.mp4")).toEqual([
      "wedding_",
      "day-",
      "one.",
      "final_",
      "cut.mp4",
    ]);
  });

  it("never parts the extension or the version from the name", () => {
    expect(breakableName("v2 - Launch_reel.mp4")).toEqual(["v2\u00a0-\u00a0Launch_", "reel.mp4"]);
    expect(breakableName("photo.HEIC")).toEqual(["photo.HEIC"]);
  });

  it("gives every character back", () => {
    for (const name of ["a__b--c..d.txt", "IMG 2210.HEIC", "no-extension", "ends_with_"]) {
      expect(breakableName(name).join("")).toBe(name);
    }
  });
});
