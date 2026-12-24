import { afterEach, describe, expect, it, vi } from "vitest";

import { askUnsaved } from "./ask-unsaved";
import { anyEditDirty, setEditDirty } from "./edit-guard";

afterEach(() => {
  setEditDirty("profile", false);
});

describe("unsaved changes on the page (2.9, v7.5)", () => {
  it("asks nothing when nothing is unsaved", () => {
    const resume = vi.fn();
    expect(askUnsaved(resume)).toBe(false);
    expect(resume).not.toHaveBeenCalled();
  });

  it("asks the editor that holds changes, which resumes once they are discarded", () => {
    const resume = vi.fn();
    const ask = vi.fn();
    setEditDirty("profile", true, ask);
    expect(anyEditDirty()).toBe(true);
    expect(askUnsaved(resume)).toBe(true);
    expect(ask).toHaveBeenCalledExactlyOnceWith(resume);
    expect(resume).not.toHaveBeenCalled();
  });

  it("asks nothing once the changes are saved or discarded", () => {
    const ask = vi.fn();
    setEditDirty("profile", true, ask);
    setEditDirty("profile", false, ask);
    expect(anyEditDirty()).toBe(false);
    expect(askUnsaved(vi.fn())).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});
