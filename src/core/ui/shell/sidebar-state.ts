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

/** What a key press needs to carry to be the shortcut; a DOM `KeyboardEvent` has all of it. */
export type ShortcutPress = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat" | "defaultPrevented"
> & { target: EventTarget | null };

/** Where typing a backslash means a backslash: never the shortcut there. */
const TYPING = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Ctrl+\ (⌘\ on a Mac) toggles the sidebar (owner 20 Dec 2026), as in Linear or Notion; never
 * with Alt or Shift, never held down, never inside a text field.
 */
export function isSidebarShortcut(press: ShortcutPress): boolean {
  if (press.defaultPrevented || press.repeat || press.altKey || press.shiftKey) return false;
  if (press.ctrlKey === press.metaKey) return false;
  if (press.code !== "Backslash" && press.key !== "\\") return false;
  const target = press.target;
  return !(
    typeof Element !== "undefined" &&
    target instanceof Element &&
    target.closest(TYPING) !== null
  );
}

/** The shortcut as the person's keyboard writes it, for the toggle's tooltip. */
export function sidebarShortcutLabel(platform: string): string {
  return /mac|iphone|ipad/i.test(platform) ? "⌘\\" : "Ctrl+\\";
}
