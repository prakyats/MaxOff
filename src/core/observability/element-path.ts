/**
 * Where on the screen somebody tapped or typed, for an error report (ARCHITECTURE §18.2, v7.5): the
 * element's tag and the `data-slot`s around it, outermost first,
 * `main[data-slot="task-page"] > form[data-slot="composer"] > button`. A `data-slot` is a constant in
 * the code and names a part of a screen. Nothing else is read: a label, a title, a picture's
 * alternative text and a field's name often hold a person's, a client's or a task's name.
 */
const MOST_PARTS = 5;
const MOST_STEPS = 24;
const TAG = /^[a-z][a-z0-9-]{0,40}$/;
const SLOT = /^[a-z][a-z0-9-]{0,60}$/;

interface ElementLike {
  tagName: string;
  getAttribute(name: string): string | null;
  parentNode?: unknown;
}

function isElementLike(value: unknown): value is ElementLike {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ElementLike).tagName === "string" &&
    typeof (value as ElementLike).getAttribute === "function"
  );
}

export function elementPath(target: unknown): string {
  const parts: string[] = [];
  let current = target;
  for (let step = 0; step < MOST_STEPS && parts.length < MOST_PARTS; step += 1) {
    if (!isElementLike(current)) break;
    const tag = current.tagName.toLowerCase();
    const slot = current.getAttribute("data-slot") ?? "";
    if (TAG.test(tag)) {
      if (SLOT.test(slot)) parts.unshift(`${tag}[data-slot="${slot}"]`);
      else if (step === 0) parts.unshift(tag);
    }
    current = current.parentNode;
  }
  return parts.join(" > ") || "<unknown>";
}

const PATH =
  /^(?:<unknown>|[a-z][a-z0-9-]*(?:\[data-slot="[a-z][a-z0-9-]*"\])?(?: > [a-z][a-z0-9-]*(?:\[data-slot="[a-z][a-z0-9-]*"\])?)*)$/;

/** True for a line `elementPath` wrote: only tags and `data-slot`s. */
export function isElementPath(line: string): boolean {
  return PATH.test(line);
}
