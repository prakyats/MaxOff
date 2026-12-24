"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect } from "react";

/** The task a line was tapped for, by its address, and the title that line showed. */
let tapped: { pathname: string; title: string } | null = null;

/**
 * The title a tapped line shows of its task, or null where it shows none for sure: the line's title
 * slot, or a table's plain link. Never a guess: the outline would promise it.
 */
export function titleOnLine(link: Element): string | null {
  const slots = link.querySelectorAll('[data-slot$="-title"]');
  const holder = slots[slots.length - 1] ?? (link.closest("td") === null ? null : link);
  if (holder === null) return null;
  for (const node of holder.childNodes) {
    const text = node.nodeType === Node.TEXT_NODE ? node.nodeValue?.trim() : "";
    if (text) return text;
  }
  return null;
}

/** Said at the tap, before the outline is drawn (`TaskTapSkeleton`). */
export function rememberTapped(pathname: string, link: Element): void {
  const title = titleOnLine(link);
  tapped = title === null ? null : { pathname, title };
}

export const tappedTitle = (pathname: string): string | null =>
  tapped?.pathname === pathname ? tapped.title : null;

/** The task's page stands: from here on its title is the page's to say (it may be renamed there). */
export function forgetTapped(pathname: string): void {
  if (tapped?.pathname === pathname) tapped = null;
}

const FULL_TITLE =
  "text-lg leading-7 font-semibold tracking-tight break-words before:content-[attr(data-title)] md:hidden";

/** `TappedPhoneTitle` for an outline that was drawn before the tap: put in the place of its bar. */
export function drawPhoneTitle(outline: Element, title: string): void {
  const bar = outline.querySelector('[data-slot="loading-task-title-bar"]');
  if (bar === null) return;
  const full = document.createElement("p");
  full.setAttribute("aria-hidden", "true");
  full.setAttribute("data-slot", "loading-task-title-full");
  full.setAttribute("data-title", title);
  full.className = FULL_TITLE;
  bar.replaceWith(full);
}

/**
 * The outline's title: the tapped line's own words, which are the page's title already (the owner,
 * 24 Dec 2026: an outline shows what the line knew); `children`, the bar, where no line was tapped.
 */
export function TappedTitle({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The outline goes when the page comes.
  useEffect(() => () => forgetTapped(pathname), [pathname]);
  return tappedTitle(pathname) ?? children;
}

/** A phone's full title under its one-line bar, drawn as the page draws it (`task-title-full`). */
export function TappedPhoneTitle({ children }: { children: ReactNode }) {
  const title = tappedTitle(usePathname());
  if (title === null) return children;
  return (
    <p aria-hidden data-slot="loading-task-title-full" data-title={title} className={FULL_TITLE} />
  );
}
