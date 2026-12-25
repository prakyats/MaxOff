/**
 * What of a new screen comes in softly and what stands still (Motion, 24 Dec 2026). `next` took the
 * place of `before`, an outline or an earlier part, which is out of the document by now.
 *
 * A part that says the same in both and was no outline stands still (the back link, the title, the
 * tabs). A part that holds outline bars and is built alike is looked into, so its frame stands still
 * and only its words come in. Anything else comes in as one.
 */
const BAR = '[data-slot="skeleton"], .animate-pulse, [class*="animate-pulse"]';
const DEEPEST = 9;

export function comingIn(next: Element, before: Element | null, depth = 0): Element[] {
  if (before === null || before.tagName !== next.tagName) return [next];
  const outline = before.matches(BAR) || before.querySelector(BAR) !== null;
  if (!outline) return before.textContent === next.textContent ? [] : [next];
  if (depth >= DEEPEST || before.matches(BAR) || next.children.length === 0) return [next];
  const taken = new Set<Element>();
  const pairs: [Element, Element | null][] = [];
  for (const child of next.children) {
    const mate = mateOf(child, before, taken);
    if (mate !== null) taken.add(mate);
    pairs.push([child, mate]);
  }
  // Nothing in it is built alike: it comes in as one, not as a scatter of parts.
  if (taken.size === 0) return [next];
  return pairs.flatMap(([child, mate]) => comingIn(child, mate, depth + 1));
}

/** The part of the outline that stands for `child`: the same slot first, else built the same way. */
function mateOf(child: Element, before: Element, taken: Set<Element>): Element | null {
  const slot = child.getAttribute("data-slot");
  for (const other of before.children) {
    if (taken.has(other) || other.tagName !== child.tagName) continue;
    if (slot !== null && other.getAttribute("data-slot") === slot) return other;
    // The same look: enough by itself where there is one, and for a bare wrapper only without a name.
    const bare = child.className === "" && (slot ?? other.getAttribute("data-slot")) !== null;
    if (typeof child.className === "string" && other.className === child.className && !bare)
      return other;
  }
  return null;
}
