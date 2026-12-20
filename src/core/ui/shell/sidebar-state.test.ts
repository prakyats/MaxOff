import { describe, expect, it } from "vitest";

import {
  otherSidebarState,
  SIDEBAR_COOKIE,
  sidebarCookie,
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
