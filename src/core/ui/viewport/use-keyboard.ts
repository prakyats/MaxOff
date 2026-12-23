"use client";

import { useSyncExternalStore } from "react";

import { keyboardState, type KeyboardState } from "./keyboard";

/**
 * The keyboard as the page sees it (`keyboard.ts`), live: `inset` (how far it covers the layout
 * viewport's bottom) and the visible `height`. Follows `visualViewport`'s resize and scroll. One
 * shared snapshot per change, so every user re-renders with the same numbers. On the server and
 * before hydration: closed.
 *
 * Asking the window how tall it is lays the whole page out, so it is asked once and then only when the
 * window says something moved, never with every draw: five times as a task page came alive held up the
 * first tap on a phone (22 Dec 2026).
 */
let current: KeyboardState | null = null;
let listening = false;
const users = new Set<() => void>();

function measure(): KeyboardState {
  const next = keyboardState(window.innerHeight, window.visualViewport);
  if (!current || current.inset !== next.inset || current.height !== next.height) current = next;
  return current;
}

function moved(): void {
  // Nobody is looking: the next one to ask measures.
  if (users.size === 0) current = null;
  else {
    measure();
    for (const tell of users) tell();
  }
}

function read(): KeyboardState {
  if (!listening) {
    listening = true;
    window.visualViewport?.addEventListener("resize", moved);
    window.visualViewport?.addEventListener("scroll", moved);
    window.addEventListener("resize", moved);
  }
  return current ?? measure();
}

function subscribe(onChange: () => void): () => void {
  users.add(onChange);
  return () => users.delete(onChange);
}

const CLOSED: KeyboardState = { inset: 0, height: 0 };

export function useKeyboard(): KeyboardState {
  return useSyncExternalStore(subscribe, read, () => CLOSED);
}
