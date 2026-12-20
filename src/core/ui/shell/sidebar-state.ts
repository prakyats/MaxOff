/**
 * The laptop sidebar's width, remembered per device (owner 20 Dec 2026: a toggle collapses it to
 * an icon-only rail; it never hides). A cookie, not storage: the layout reads it, so the server
 * draws the sidebar at the right width on the first byte, with no flash and no layout shift. A
 * cookie read is no database read (ARCHITECTURE §19: nothing new waits in the shared layout).
 *
 * No cookie, or any value but `rail`, is the full sidebar.
 */
export const SIDEBAR_COOKIE = "maxoff-sidebar";

/** The sidebar element's id: what the collapse toggle controls (`aria-controls`). */
export const SIDEBAR_ID = "app-sidebar";

export type SidebarState = "full" | "rail";

/** What the cookie's value means: the rail only when it says so. */
export function sidebarStateFrom(value: string | undefined): SidebarState {
  return value === "rail" ? "rail" : "full";
}

/** The other width: what the toggle switches to. */
export function otherSidebarState(state: string | undefined): SidebarState {
  return state === "rail" ? "full" : "rail";
}

/** A year: a view preference, kept until the person changes it. */
const ONE_YEAR_S = 60 * 60 * 24 * 365;

/**
 * The `document.cookie` string that remembers `state` on this device. Readable by script (it holds
 * no secret), sent on every same-site request so the server can draw it, `Secure` on https.
 */
export function sidebarCookie(state: SidebarState, secure: boolean): string {
  return [
    `${SIDEBAR_COOKIE}=${state}`,
    "Path=/",
    `Max-Age=${ONE_YEAR_S}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}
