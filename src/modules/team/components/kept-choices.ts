"use client";

import { useState } from "react";

/**
 * What the Owner has chosen in a person's Deactivate window, kept while one of its › lines is opened
 * and the window comes back (owner 26 Dec 2026): in memory only, until the window is cancelled, the
 * person is deactivated or the app is loaded again. Without `keep` it is plain state.
 */
const kept = new Map<string, Map<string, unknown>>();

export function useKeptChoice<T>(
  keep: string | undefined,
  key: string,
  initial: T,
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const before = keep ? kept.get(keep) : undefined;
    return before?.has(key) ? (before.get(key) as T) : initial;
  });
  return [
    value,
    (next) => {
      if (keep) kept.set(keep, new Map(kept.get(keep)).set(key, next));
      setValue(next);
    },
  ];
}

export function forgetChoices(keep: string): void {
  kept.delete(keep);
}
