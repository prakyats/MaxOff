import { describe, expect, it } from "vitest";

import {
  isSidebarShortcut,
  otherSidebarState,
  SIDEBAR_COOKIE,
  sidebarCookie,
  sidebarShortcutLabel,
  sidebarStateFrom,
} from "./sidebar-state";

describe("the laptop sidebar's remembered width", () => {
  it("is the rail only when the cookie says so", () => {
    expect(sidebarStateFrom("rail")).toBe("rail");
    expect(sidebarStateFrom("full")).toBe("full");
    expect(sidebarStateFrom(undefined)).toBe("full");
    expect(sidebarStateFrom("")).toBe("full");
    expect(sidebarStateFrom("RAIL")).toBe("full");
  });

  it("toggles to the other width; anything unknown was the full sidebar", () => {
    expect(otherSidebarState("full")).toBe("rail");
    expect(otherSidebarState("rail")).toBe("full");
    expect(otherSidebarState(undefined)).toBe("rail");
  });

  it("is written for the whole app, for a year, Secure on https only", () => {
    expect(sidebarCookie("rail", true)).toBe(
      `${SIDEBAR_COOKIE}=rail; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
    );
    expect(sidebarCookie("full", false)).toBe(
      `${SIDEBAR_COOKIE}=full; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
  });
});

describe("the sidebar's shortcut", () => {
  const press = (over: Partial<Parameters<typeof isSidebarShortcut>[0]> = {}) => ({
    key: "\\",
    code: "Backslash",
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    target: null,
    ...over,
  });

  it("is Ctrl+\\ or ⌘\\, alone", () => {
    expect(isSidebarShortcut(press())).toBe(true);
    expect(isSidebarShortcut(press({ ctrlKey: false, metaKey: true }))).toBe(true);
    expect(isSidebarShortcut(press({ ctrlKey: false }))).toBe(false);
    expect(isSidebarShortcut(press({ metaKey: true }))).toBe(false);
    expect(isSidebarShortcut(press({ shiftKey: true }))).toBe(false);
    expect(isSidebarShortcut(press({ altKey: true }))).toBe(false);
    expect(isSidebarShortcut(press({ repeat: true }))).toBe(false);
    expect(isSidebarShortcut(press({ defaultPrevented: true }))).toBe(false);
    expect(isSidebarShortcut(press({ key: "|", code: "KeyA" }))).toBe(false);
    // Another layout's backslash key still has the Backslash code.
    expect(isSidebarShortcut(press({ key: "#" }))).toBe(true);
  });

  it("is written for the person's keyboard", () => {
    expect(sidebarShortcutLabel("MacIntel")).toBe("⌘\\");
    expect(sidebarShortcutLabel("Win32")).toBe("Ctrl+\\");
    expect(sidebarShortcutLabel("Linux x86_64")).toBe("Ctrl+\\");
  });
});
