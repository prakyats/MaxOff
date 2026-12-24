"use client";

import * as React from "react";

import { noteDismiss } from "@/core/ui/overlay/overlay-history";
import { ModalSetOpen } from "@/core/ui/primitives/modal-opening";

import { firstField } from "./dom";
import { isComposing } from "./keys";
import { finePointer } from "./pointer";

/**
 * What `Dialog`, `AlertDialog` and `Sheet` do with Escape and with their opening focus
 * (ARCHITECTURE §14.3 rules 4 and 5), so every overlay in the app follows them.
 */

/**
 * Escape on an open dialog or sheet. The caller's own handler runs first and may keep it open
 * (`preventDefault`). It also stays open while an IME is composing (Escape cancels the
 * composition) and while a search box inside it still has text (Escape clears the box first,
 * rule 6). Otherwise it closes as the back gesture would: its history entry is backed out.
 */
export function onLayerEscape(
  event: KeyboardEvent,
  callerHandler: ((event: KeyboardEvent) => void) | undefined,
): void {
  heard.add(event);
  callerHandler?.(event);
  if (event.defaultPrevented) return;
  if (isComposing(event) || clearsItself(event.target)) {
    event.preventDefault();
    return;
  }
  noteDismiss(event);
}

/** The Escapes a window's own Radix listener has had. */
const heard = new WeakSet<Event>();

/** The windows in the page, the top one last: what closes each, and the menu that was leaving as it came. */
const windows: { over: Element | null; escape: (event: KeyboardEvent) => void }[] = [];

const leavingMenu = () =>
  document.querySelector('[data-slot="dropdown-menu-content"][data-state="closed"]');

/**
 * Escape from the first moment a window is in the page (`Dialog`, `AlertDialog` and `Sheet` hold one). Radix adds a
 * window's own listener some milliseconds after it is drawn; an Escape in between went to the ⋯ menu it came from,
 * still fading out on top, or to nobody, and the window stayed open. So the leaving menu hands it on
 * (`onLeavingMenuEscape`), and the top window takes one nobody has had.
 */
export function EscapeFromTheStart({
  onEscapeKeyDown,
}: {
  onEscapeKeyDown: ((event: KeyboardEvent) => void) | undefined;
}): null {
  const setOpen = React.useContext(ModalSetOpen);
  const escape = React.useEffectEvent((event: KeyboardEvent) => {
    onLayerEscape(event, onEscapeKeyDown);
    if (event.defaultPrevented) return;
    event.preventDefault();
    setOpen(false);
  });
  React.useLayoutEffect(() => {
    const own = { over: leavingMenu(), escape: (event: KeyboardEvent) => escape(event) };
    const onUnheard = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || heard.has(event)) return;
      if (windows.at(-1) === own) own.escape(event);
    };
    windows.push(own);
    window.addEventListener("keydown", onUnheard);
    return () => {
      windows.splice(windows.indexOf(own), 1);
      window.removeEventListener("keydown", onUnheard);
    };
  }, []);
  return null;
}

/** Escape on a menu that is fading out: it is for the window that came from it, when there is one. */
export function onLeavingMenuEscape(event: KeyboardEvent): void {
  const menu = leavingMenu();
  const top = windows.at(-1);
  if (event.defaultPrevented || menu === null || top?.over !== menu) return;
  top.escape(event);
  event.preventDefault();
}

/** The notice at the top (`AppUpdatedNotice`), which sits over every layer. */
const NOTICE = '[data-slot="app-updated"], [data-slot="signed-out-notice"]';

/**
 * A tap outside an open dialog or sheet (its backdrop). The caller's own handler runs first and
 * may keep it open (`preventDefault`), and a tap on the notice does: what is typed below it stays.
 * Otherwise it closes as the back gesture would: its history entry is backed out. Radix closes it
 * inside the pointer (or, on touch, the click) event under way, which `noteDismiss` marks (the
 * outside event itself is Radix's own, dispatched inside it).
 */
export function onLayerOutside<E extends Event>(
  event: E,
  callerHandler: ((event: E) => void) | undefined,
): void {
  callerHandler?.(event);
  if (event.target instanceof Element && event.target.closest(NOTICE)) event.preventDefault();
  if (event.defaultPrevented) return;
  noteDismiss();
}

/** A search box with text: its own Escape empties it (the table's search, rule 6). */
function clearsItself(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type === "search" && target.value !== "";
}

/**
 * Where focus goes when a dialog or sheet opens (rule 5). The caller's own handler runs first
 * and may take it (`preventDefault`: the select's list focuses its chosen row). On a laptop the
 * first field takes focus, so typing starts at once; with no field, Radix's own choice stands.
 * On touch nothing that opens the keyboard is focused: the surface itself takes focus, which
 * keeps the focus trap and the screen reader inside it.
 */
export function onLayerOpenFocus(
  event: Event,
  callerHandler: ((event: Event) => void) | undefined,
): void {
  callerHandler?.(event);
  if (event.defaultPrevented) return;
  const container = event.target;
  if (!(container instanceof HTMLElement)) return;
  // A field the dialog focused itself (`autoFocus`, laptop only) already holds focus.
  if (container.contains(document.activeElement) && document.activeElement !== container) return;
  if (finePointer()) {
    const field = firstField(container);
    if (field) {
      event.preventDefault();
      field.focus();
    }
    return;
  }
  event.preventDefault();
  container.focus({ preventScroll: true });
}

/**
 * Where focus goes when a dialog or sheet closes (v7.5 keyboard audit K1): back to what had it
 * when the layer opened, so Tab carries on from the row or button that opened it. Radix returns
 * focus only to a `*Trigger`; most of MaxOff's layers open from state (a ⋯ menu item, a row's
 * Approve), and focus fell to `<body>`, the top of the page.
 * The opener is read on the render that opens the layer (`opening`, `modal-opening.ts`), before
 * anything is committed: a field with `autoFocus` takes focus during the commit, before Radix's
 * own open-focus event (which then never fires). What it returns runs as the layer closes; the
 * caller's own handler runs first and may take it (`preventDefault`). An opener that left the
 * page meanwhile (the row was decided) leaves Radix's own choice standing.
 */
export function useLayerReturnFocus(
  opening: number,
  callerHandler: ((event: Event) => void) | undefined,
): (event: Event) => void {
  // A layer mounted already open (rendered only while open) reads it on its first render.
  const [origin, setOrigin] = React.useState(() => originOf(opening));
  // Derived from the previous render, as `useModalOpening` does: this render opens the layer.
  if (origin.opening !== opening) setOrigin(originOf(opening));
  const target = origin.element;
  return (event) => {
    callerHandler?.(event);
    if (event.defaultPrevented || !target?.isConnected) return;
    // On touch what takes text is left alone: focusing it would open the on-screen keyboard.
    if (!finePointer() && target.matches(":read-write")) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
  };
}

/** What has focus as this opening renders; nothing before the first, nor on the server. */
const originOf = (opening: number) => ({
  opening,
  element: opening && typeof document === "object" ? focusOrigin(document.activeElement) : null,
});

/**
 * The element a layer should hand focus back to. A ⋯ menu's item is gone once its menu closes,
 * so the menu's own trigger stands in (Radix labels the menu with its trigger's id).
 */
export function focusOrigin(active: Element | null): HTMLElement | null {
  const menu = active?.closest('[role="menu"]');
  const origin = menu
    ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "")
    : active;
  return origin instanceof HTMLElement && origin !== document.body ? origin : null;
}
