import { FIRST_ON_BACK, VIEW_LINK_ATTRIBUTE } from "@/core/ui/navigation/attributes";
import { NAV_TARGET_ATTRIBUTE } from "@/core/ui/navigation/progress";

import { comingIn } from "./blend";
import { HELD_BACK, personsBack } from "./held-back";
import { REDUCED_MOTION_QUERY } from "./nav-types";
import { canSlide } from "./slide";
import { MOTION, MOTION_EASE } from "./values";

/**
 * How one state becomes the next, everywhere (owner, 24 Dec 2026: "smooth transitions and animations
 * for each and every transition", without changing a page). Loaded after the page by `RouteTransition`,
 * so it costs no first load; until it is there, and where a browser can't do it, a change is the plain
 * one it always was.
 *
 * **It never decides when, only how.** React changes the page exactly when it did before; this looks
 * at what changed, before the browser paints it, and lets the difference come in by `transform` and
 * `opacity` (but for two things that would be stretched by them: a window that grows, `grow`, and a tab's
 * plate, `glidePlate`). The new state is whole, live and tappable from its first frame: nothing waits for a
 * movement. A finger, a click or a key ends every movement at once (`land`), and with less motion set
 * nothing starts.
 */

const ROUTE = '#main > [data-slot="route"]';
/** The outline a tap drew over the screen it was made on (`TaskTapSkeleton`). */
const TAP_OUTLINE = '#main > [data-slot="tap-skeleton"]';
/**
 * What says and does the same on every page: the side menu, the phone's bar, a laptop's bell and photo. (The phone's
 * bell is part of each page's own title, another one after the change.)
 */
const BARS =
  '[data-slot="sidebar"], [data-slot="bottom-nav"], [data-slot="top-bar-bell"], [data-slot="top-bar-me"]';
const OUTLINE = '[data-slot="skeleton"], [data-slot^="loading"], [aria-busy="true"]';
/** On `<html>` while the old page is being kept as a fading picture (`globals.css`). */
const OLD_PAGE = "data-old-page";
/** On `<html>` from then until that picture has gone. */
const PAGE_FADES = "data-page-fades";
const LAYER = "motion-layer";
/** A change this soon after a tap is the tap's own answer. */
const ANSWER_MS = 150;
/** Past this a list or a page is too much to look at piece by piece: it changes as before. */
const MANY = 80;

/** Less motion is asked for. Kept, not asked each time: asking makes the browser bring its styles up to date. */
let less = false;
const calm = () => less;

/* ── What is moving now ─────────────────────────────────────────────────────────────────────── */

const moving = new Set<Animation>();
/** Of these, the ones of a window that changes its size (`grow`). */
const growing = new Set<Animation>();
/** And the ones of what goes to its new place in one step with what stands around it (`glide`). */
const gliding = new Set<Animation>();
const leaving = new Set<Element>();
let oldPage: ViewTransition | null = null;
/** The new page stands: from here on the picture may be taken away. Before it, React would hear of a failure. */
let stands = false;
/** Something was touched while the change was being made: it is then shown with no movement. */
let hurried = false;

/** The last frame is left out where a thing ends as it is (a dimmed line ends dimmed). */
function move(
  target: Element,
  frames: Keyframe[],
  duration: number,
  { pseudoElement, after }: { pseudoElement?: string; after?: () => void } = {},
): Animation {
  const animation = target.animate(frames, {
    duration,
    easing: MOTION_EASE,
    // The old page's picture stays gone until the browser takes it away, a frame later.
    ...(pseudoElement === undefined ? {} : { pseudoElement, fill: "forwards" as const }),
  });
  moving.add(animation);
  const over = () => {
    moving.delete(animation);
    growing.delete(animation);
    gliding.delete(animation);
    after?.();
  };
  animation.finished.then(over, over);
  return animation;
}

/** Pushed further than this, a thing comes in at its new place: it would only cross what is there. */
const FAR_PX = 240;

const fadeIn = (element: Element, duration: number = MOTION.base) =>
  move(element, [{ opacity: 0 }, {}], duration);

/** What moves under a finger stands still there until it lifts: `let go` puts it in its place. */
const held = new Set<Animation>();
let lifting: number | undefined;

/**
 * It stands still where the press found it. `pause` alone waits for the thread that draws, which is a frame or
 * more ahead: a window coming up went on by up to 40 px between a press and its lift, and a tick box pressed
 * in it took no click (26 Dec 2026, "Not sure yet" in Add a deliverable).
 */
function standStill(animation: Animation): void {
  const at = animation.currentTime;
  animation.pause();
  animation.currentTime = at;
  held.add(animation);
}

/** The click has been made where the finger was: what stood still for it goes to its place. */
function letGo(): void {
  window.clearTimeout(lifting);
  for (const animation of held) {
    if (animation instanceof CSSAnimation) animation.finish();
    else animation.cancel();
  }
  held.clear();
}

const carries = (animation: Animation, pressed: Element | null) =>
  pressed !== null &&
  animation.effect instanceof KeyframeEffect &&
  animation.effect.pseudoElement === null &&
  animation.effect.target?.contains(pressed) === true &&
  // A fade doesn't move anything from under a finger: it is simply over.
  animation.effect.getKeyframes().some((frame) => "transform" in frame);

/**
 * Every movement is over: the screen is what it was going to be. All but what the finger is on: moved
 * away from under it, its click would land beside it (25 Dec 2026, "Save" in Set dates, 3 of 10).
 * Where that glides, all stands still with it: the lines around it, let go alone, went to their new places
 * at once, and one's "Preview" lay over the button the finger was on (26 Dec 2026, "Add project template").
 */
function land(pressed: Element | null = null, typing = false): void {
  letGo();
  if (!typing) flying = null;
  if (oldPage !== null && !stands) hurried = true;
  else {
    oldPage?.skipTransition();
    oldPage = null;
  }
  const still = [...gliding].some((one) => moving.has(one) && carries(one, pressed));
  for (const animation of [...moving]) {
    // Written into while it grows (New task's Title): the window goes on, only a key that does something ends it.
    if (typing && growing.has(animation)) continue;
    if (still || carries(animation, pressed)) standStill(animation);
    else animation.cancel();
    moving.delete(animation);
  }
  for (const element of [...leaving]) {
    // The ground of a window that goes on growing under the words.
    if (typing && growing.size > 0 && element.getAttribute("data-slot") === LAYER) continue;
    leaving.delete(element);
    element.remove();
  }
}

/** Something already gone stays in sight a moment, out of reach of fingers, keys and readers. */
function leave(element: HTMLElement, frames: Keyframe[], duration: number): void {
  leaving.add(element);
  const animation = element.animate(frames, { duration, easing: MOTION_EASE, fill: "forwards" });
  const over = () => {
    leaving.delete(element);
    element.remove();
  };
  animation.finished.then(over, over);
}

/* ── From page to page ──────────────────────────────────────────────────────────────────────── */

/**
 * React starts a view transition for every page change (`RouteTransition`). Only the **old** page is
 * kept, as a picture that fades above the new one, which is the live page itself.
 *
 * React waits for one view transition to be over before it draws anything else, so for React this one
 * is over as soon as the new page stands (`finished`); and a change it starts while the picture still
 * fades is made at once, under it. So no movement ever holds the page's own content back.
 */
function keepOldPage(): void {
  if (typeof document.startViewTransition !== "function") return;
  const real = document.startViewTransition.bind(document);
  const root = document.documentElement;
  const start = (arg?: ViewTransitionUpdateCallback | StartViewTransitionOptions | null) => {
    const update = typeof arg === "function" ? arg : arg?.update;
    // The installed app's own slide has its names and its time (`slide.ts`).
    const typed = typeof arg === "object" && [...(arg?.types ?? [])].length > 0 && canSlide();
    const named = typed || root.hasAttribute("data-nav-slide");
    if (calm() || named || !update) return real(arg as never);
    if (oldPage !== null) return atOnce(update);
    const from = document.querySelector(ROUTE);
    // Hidden under the outline a tap drew: there is no old page to look at any more.
    if (from?.checkVisibility() !== true || document.querySelector(TAP_OUTLINE) !== null)
      return atOnce(update);
    root.style.setProperty("--page-around-bars", aroundTheBars());
    root.setAttribute(PAGE_FADES, "");
    root.setAttribute(OLD_PAGE, "");
    const transition = real(() => {
      root.removeAttribute(OLD_PAGE);
      return update();
    });
    oldPage = transition;
    stands = false;
    hurried = false;
    // React hears of `ready` after this and gathers the transition's animations then, to cancel them
    // once it is over: the picture's own fade starts right after that, so it isn't one of them.
    const stood = transition.ready.then(
      () =>
        void Promise.resolve().then(() => {
          const to = document.querySelector(ROUTE);
          stands = true;
          if (to === null || to === from || oldPage !== transition || hurried) {
            transition.skipTransition();
            return;
          }
          const fade = [{ opacity: 1 }, { opacity: 0 }];
          move(root, fade, MOTION.out, { pseudoElement: "::view-transition-old(old-page)" });
          fadeIn(to);
          fly(to);
        }),
      () => undefined,
    );
    const over = () => {
      root.removeAttribute(OLD_PAGE);
      root.removeAttribute(PAGE_FADES);
      root.style.removeProperty("--page-around-bars");
      if (oldPage === transition) oldPage = null;
    };
    transition.finished.then(over, over);
    return {
      ready: transition.ready,
      updateCallbackDone: transition.updateCallbackDone,
      // Never before the change itself is made: `slideBack` takes no second back until then.
      finished: Promise.allSettled([stood, transition.updateCallbackDone]).then(() => undefined),
      skipTransition: () => transition.skipTransition(),
      types: transition.types,
    } as ViewTransition;
  };
  document.startViewTransition = start as typeof document.startViewTransition;
}

/** What stands over every page and stays live: the bars, messages, bands. */
const OVER_IT = [
  '[data-slot="top-bar-controls"]',
  '[data-slot="top-bar"]',
  '[data-slot="bottom-nav"]',
  "[data-sonner-toast]",
  '[data-slot="offline-banner"], [data-slot="app-updated"], [data-slot="signed-out-notice"]',
  '[data-slot="push-banner"]',
].join();

/**
 * The window without what stands over the page. Kept as pictures of their own above the fading page, the
 * bars took no tap: it fell through to the page for as long as the fade went on (25 Dec 2026).
 */
function aroundTheBars(): string {
  const holes: { left: number; top: number; right: number; bottom: number; round: number }[] = [];
  for (const part of document.querySelectorAll(OVER_IT)) {
    // A top bar is a bar, or (Soft, at the page's top) only the room its round controls stand in: the one or
    // the other. Scrolled, it hides what lies under it: the fading page would show that again.
    const bar = part.closest('[data-slot="top-bar"]');
    if (bar !== null) {
      const filled =
        window.scrollY > 0 || !/, 0\)$|^transparent$/.test(getComputedStyle(bar).backgroundColor);
      if (filled !== (part === bar)) continue;
    }
    const { left, top, right, bottom, width, height } = part.getBoundingClientRect();
    if (width === 0 || height === 0) continue;
    let hole = {
      left,
      top,
      right,
      bottom,
      round: parseFloat(getComputedStyle(part).borderTopLeftRadius) || 0,
    };
    // Two that lie over each other (messages in a pile) are one: where two holes meet there is none.
    for (let index = 0; index < holes.length; index += 1) {
      const other = holes[index];
      if (other === undefined) continue;
      const apart =
        other.right <= hole.left ||
        hole.right <= other.left ||
        other.bottom <= hole.top ||
        hole.bottom <= other.top;
      if (apart) continue;
      hole = {
        left: Math.min(hole.left, other.left),
        top: Math.min(hole.top, other.top),
        right: Math.max(hole.right, other.right),
        bottom: Math.max(hole.bottom, other.bottom),
        round: Math.min(hole.round, other.round),
      };
      holes.splice(index, 1);
      // Larger now: it may meet one that was passed.
      index = -1;
    }
    holes.push(hole);
  }
  const paths = holes.map(({ left, top, right, bottom, round }) => {
    const [width, height] = [right - left, bottom - top];
    const r = Math.min(round, width / 2, height / 2);
    const corner = (x: number, y: number) => `a${r} ${r} 0 0 1 ${x} ${y}`;
    return (
      `M${left + r} ${top}h${width - 2 * r}${corner(r, r)}v${height - 2 * r}${corner(-r, r)}` +
      `h${2 * r - width}${corner(-r, -r)}v${2 * r - height}${corner(r, -r)}z`
    );
  });
  const all = `M0 0H${window.innerWidth}V${window.innerHeight}H0z`;
  return `path(evenodd, "${[all, ...paths].join("")}")`;
}

/** The change itself, now, with nothing to look at: what a browser without view transitions does. */
function atOnce(update: ViewTransitionUpdateCallback): ViewTransition {
  const done = Promise.resolve()
    .then(update)
    .then(() => undefined);
  return {
    ready: done,
    updateCallbackDone: done,
    finished: done,
    skipTransition: () => undefined,
    types: new Set<string>(),
  } as unknown as ViewTransition;
}

/* ── The tapped words travel to the title ───────────────────────────────────────────────────── */

interface Words {
  text: string;
  left: number;
  middle: number;
  size: number;
  at: number;
  /** A line of the laptop's menu. */
  menu?: boolean;
}
let tapped: Words | null = null;
/** A laptop's width, kept as `less` is. */
let wide = false;

/** The words of a link that open a page of that name: read at the tap, before anything changes. */
function wordsOf(link: Element, fewest = 3): Words | null {
  const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
  let best: Words | null = null;
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.nodeValue?.trim() ?? "";
    const parent = node.parentElement;
    if (text.length < fewest || parent === null || parent.closest(".sr-only") !== null) continue;
    const size = parseFloat(getComputedStyle(parent).fontSize);
    if (best !== null && best.size >= size && best.text.length >= text.length) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getClientRects()[0];
    if (box === undefined) continue;
    best = { text, left: box.left, middle: box.top + box.height / 2, size, at: performance.now() };
  }
  return best;
}

/**
 * What travels from a tapped link. From the menu every line's name goes to its page's title, however far, but
 * for the three that stand low in it (owner, 25 Dec 2026: "don't include that effect for reports and settings
 * because I feel that it is a bit lower on the page"; Help is lower still).
 */
const LOW_IN_MENU = '[data-nav="reports"], [data-nav="settings"], [data-slot="sidebar-help"]';
function travelling(link: Element): Words | null {
  if (link.closest('[data-slot="sidebar"]') === null) return wordsOf(link);
  if (link.matches(LOW_IN_MENU)) return null;
  // "Me" too.
  const words = wordsOf(link, 2);
  return words === null ? null : { ...words, menu: link.hasAttribute("data-nav") };
}

/** The title on its way, and how. */
let flying: {
  title: Element;
  way: Animation;
  frames: Keyframe[];
  origin: string;
  at: number;
} | null = null;

function travel(title: HTMLElement, frames: Keyframe[], origin: string, since = 0): void {
  if (since >= MOTION.slow) return;
  title.style.transformOrigin = origin;
  // It passes over the menu's other lines: a tap there is theirs.
  title.style.pointerEvents = "none";
  const known = new Set(moving);
  const after = () => {
    title.style.transformOrigin = "";
    title.style.pointerEvents = "";
  };
  move(title, frames, MOTION.slow, { after });
  const way = [...moving].find((animation) => !known.has(animation));
  if (way === undefined) return;
  way.currentTime = since;
  flying = { title, way, frames, origin, at: performance.now() - since };
}

/** Words travel only this part of the window's width: across the whole page they would fly. */
const NEAR = 1 / 4;

/**
 * The new page's title starts where its words were tapped, if near; a laptop's only (a phone slides).
 * `stood`: this title was there already, in the page's outline. It never sets out again.
 */
function fly(within: ParentNode, stood = false): void {
  // The page has taken its outline's place while the title was on its way: the page's own goes on from there.
  if (flying !== null && !flying.title.isConnected) {
    const { title, way, frames, origin, at } = flying;
    const next = within.querySelector("h1");
    const goesOn = way.playState === "running";
    if (goesOn && next === null) return;
    flying = null;
    if (goesOn && next?.textContent === title.textContent) {
      way.cancel();
      travel(next as HTMLElement, frames, origin, performance.now() - at);
      return;
    }
  }
  if (tapped === null || !wide || stood) return;
  const gone = performance.now() - tapped.at;
  const title = within.querySelector("h1");
  // Late, a list's name is forgotten; the menu's still says where one went, however long the page took.
  if (title === null || (gone > 1_500 && tapped.menu !== true)) return;
  // The menu's word and the title may differ ("Tasks", "My tasks"): then the title comes in on its way.
  const same = title.textContent?.trim() === tapped.text;
  if (!same && tapped.menu !== true) return;
  const range = document.createRange();
  range.selectNodeContents(title);
  const box = range.getClientRects()[0];
  if (box === undefined) return;
  const scale = tapped.size / parseFloat(getComputedStyle(title).fontSize);
  const own = title.getBoundingClientRect();
  const x = tapped.left - box.left;
  const y = tapped.middle - (box.top + box.height / 2);
  if (tapped.menu !== true && Math.hypot(x, y) > window.innerWidth * NEAR) return;
  tapped = null;
  const from = {
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
    ...(same ? {} : { opacity: 0 }),
  };
  travel(title, [from, {}], `${box.left - own.left}px ${box.top + box.height / 2 - own.top}px`);
}

/* ── The outline turns into the page ────────────────────────────────────────────────────────── */

interface Box {
  of: Element;
  left: number;
  top: number;
  width: number;
  height: number;
  radius: string;
  fill: string;
  line: string;
}
/** What the outline looks like on the screen, read once it stands: it can't be read when it is gone. */
let drawing: { boxes: Box[]; scroll: number } = { boxes: [], scroll: 0 };

function draw(outlines: Element[]): void {
  // What an outline drawn earlier still shows, read again only if the page has moved under it.
  const known = drawing.scroll === window.scrollY ? drawing.boxes : [];
  const boxes = known.filter(({ of }) => of.isConnected);
  drawing = { boxes, scroll: window.scrollY };
  const all = outlines.flatMap((outline) => [outline, ...outline.querySelectorAll("*")]);
  if (all.length > 1_500) return;
  for (const element of all) {
    const box = element.getBoundingClientRect();
    if (box.width < 4 || box.height < 4) continue;
    if (box.bottom < 0 || box.top > window.innerHeight) continue;
    const style = getComputedStyle(element);
    const fill = style.backgroundColor;
    const lined = parseFloat(style.borderTopWidth) > 0 && parseFloat(style.borderBottomWidth) > 0;
    if (/, 0\)$|\/ 0\)$|^transparent$/.test(fill) && !lined) continue;
    if (style.visibility === "hidden" || style.opacity === "0") continue;
    boxes.push({
      of: element,
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
      radius: style.borderRadius,
      fill,
      line: lined ? `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}` : "",
    });
    if (boxes.length >= 140) break;
  }
}

/** The outline's boxes dissolve above the page that took its place. */
function dissolve(outline: Node): void {
  const boxes = drawing.boxes.filter(({ of }) => outline.contains(of));
  if (boxes.length === 0) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("data-slot", LAYER);
  const by = drawing.scroll - window.scrollY;
  for (const box of boxes) {
    const piece = document.createElement("i");
    piece.style.cssText = `left:${box.left}px;top:${box.top + by}px;width:${box.width}px;height:${box.height}px;border-radius:${box.radius};background:${box.fill};border:${box.line || 0}`;
    layer.append(piece);
  }
  document.body.append(layer);
  leave(layer, [{ opacity: 1 }, { opacity: 0 }], MOTION.out);
}

const onScreen = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
};

function reveal(gone: Element[], came: Element[]): void {
  gone.forEach(dissolve);
  const parts = came.flatMap((next, index) => comingIn(next, gone[index] ?? null));
  const seen = parts.filter(onScreen);
  for (const part of seen.length > MANY ? came : seen) fadeIn(part);
  const name = (part: Element) => part.querySelector("h1")?.textContent;
  for (const next of came) {
    const title = name(next);
    fly(next, title !== undefined && gone.some((was) => name(was) === title));
  }
}

/* ── What a tap opens, folds or adds on the page ────────────────────────────────────────────── */

interface Place {
  element: Element;
  top: number;
  left: number;
}
let tap: {
  at: number;
  path: string;
  /** The view it was made on: another one in the address is this tap's own answer, however late. */
  search: string;
  answered: number;
  scroll: number;
  below: Place[];
} | null = null;

/** Whether what changes now is what the last tap asked for. */
function answersTap(): boolean {
  if (tap === null) return false;
  const now = performance.now();
  if (now - tap.at < ANSWER_MS) return true;
  // Another view, or another tab with an address of its own (a client's Work and About).
  if (window.location.pathname === tap.path && window.location.search === tap.search) return false;
  if (tap.answered === 0) tap.answered = now;
  return now - tap.answered < ANSWER_MS;
}

/** Everything that follows `from`, level by level, up to the page or the window it stands in. */
function following(from: Element): Element[] {
  const found: Element[] = [];
  const end = from.closest('[role="dialog"], [role="alertdialog"], #main');
  if (end === null) return found;
  for (
    let level: Element | null = from;
    level !== null && level !== end;
    level = level.parentElement
  ) {
    for (let next = level.nextElementSibling; next !== null; next = next.nextElementSibling) {
      if (found.length >= MANY) return [];
      found.push(next);
    }
  }
  return found;
}

/** A moved block takes what is fixed to the screen's foot along (a phone's "New task" bar): it isn't moved. */
const holdsFixed = (element: Element) =>
  [...element.querySelectorAll('[class*="fixed"]')].some(
    (part) => getComputedStyle(part).position === "fixed",
  );

function placesOf(elements: Element[]): Place[] {
  const places: Place[] = [];
  for (const element of elements) {
    const box = element.getBoundingClientRect();
    if (box.height === 0 || box.top > window.innerHeight * 3) continue;
    const { position } = getComputedStyle(element);
    if (position === "fixed" || position === "sticky" || position === "absolute") continue;
    if (holdsFixed(element)) continue;
    places.push({ element, top: box.top, left: box.left });
  }
  return places;
}

/** What stood elsewhere a moment ago glides from there. */
function glide(places: Place[], scrolled = 0): void {
  const steps = places.map(({ element, top, left }) => {
    if (!element.isConnected) return null;
    const box = element.getBoundingClientRect();
    return { element, box, x: left - box.left, y: top - scrolled - box.top };
  });
  for (const step of steps) {
    if (step === null || step.box.height === 0 || Math.abs(step.y) < 1) continue;
    // Another place altogether (the page was laid out anew), or never in sight: no movement.
    if (Math.abs(step.x) > 1) continue;
    const seen = step.box.top < window.innerHeight && step.box.bottom > 0;
    const was = step.box.top + step.y;
    if (!seen && (was > window.innerHeight || was + step.box.height < 0)) continue;
    if (Math.abs(step.y) > FAR_PX) {
      if (seen) fadeIn(step.element);
      continue;
    }
    gliding.add(move(step.element, [{ transform: `translateY(${step.y}px)` }, {}], MOTION.base));
  }
}

const CONTROL = "a[href], button, summary, label, [role='tab']";
/** What the finger is on, and where everything stood when it went down. */
let pressed: { control: Element; words: Words | null; below: Place[]; scroll: number } | null =
  null;

/**
 * Read when the finger goes down, not at the click: nothing has changed since the last picture then, so
 * the browser has every place at hand. At the click the press itself has made the page's styles stale,
 * and reading made a slow machine work them out twice before it could answer (measured, +200 ms).
 */
function onPress(event: PointerEvent): void {
  const busy = moving.size > 0 || leaving.size > 0 || oldPage !== null;
  const closing = document.querySelector(CLOSING) !== null;
  pressedAt = { x: event.clientX, y: event.clientY };
  if (!secondOfTwo(event)) missed = null;
  land(event.target instanceof Element ? event.target : null);
  settleWindow(event, closing);
  measureWindows();
  pressed = null;
  if (calm() || !event.isPrimary || event.button !== 0) return;
  const control = event.target instanceof Element ? event.target.closest(CONTROL) : null;
  if (control === null) return;
  const link = control.closest("a[href]");
  // What moved a moment ago can't be read now. The menu never moves: its names go however fast one taps.
  if (busy && link?.closest('[data-slot="sidebar"]') == null) return;
  // A link takes the whole page with it, or a tab's part: nothing under it has a place to come from.
  pressed = {
    control,
    words: link === null ? null : travelling(link),
    below: link === null ? placesOf(following(control)) : [],
    scroll: window.scrollY,
  };
}

function onClick(event: MouseEvent): void {
  const down = pressed;
  pressed = null;
  tap = null;
  tapped = null;
  // A key's click has no finger: what an earlier one read says nothing about now.
  if (down === null || event.detail === 0 || calm() || event.defaultPrevented) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const control = event.target instanceof Element ? event.target.closest(CONTROL) : null;
  if (control !== down.control) return;
  tapped = down.words === null ? null : { ...down.words, at: performance.now() };
  const now = {
    at: performance.now(),
    path: window.location.pathname,
    search: window.location.search,
    answered: 0,
    scroll: down.scroll,
    below: down.below,
  };
  tap = now;
  const fold = control.closest("summary") === null ? null : control.closest("details");
  const within = control.closest(GROWS);
  // A fold opens without anything new in its window: that may need more room for it.
  if (within !== null) {
    requestAnimationFrame(() => {
      if (!calm()) grow(within, []);
    });
  }
  if (now.below.length === 0 && fold === null) return;
  // React answers a tap before the next frame: what moved by then moved because of it.
  requestAnimationFrame(() => {
    if (tap !== now || calm() || window.location.pathname !== now.path) return;
    // The window goes to its new size, and takes what is in it along.
    if (within?.hasAttribute("data-growing") === true) return;
    glide(now.below, window.scrollY - now.scroll);
    if (fold?.open === true) {
      for (const part of fold.children) if (part.tagName !== "SUMMARY") fadeIn(part);
    }
  });
}

/* ── A list's line leaves or comes ──────────────────────────────────────────────────────────── */

/** How a line's parts stand in it. */
function shapeOf(line: Element): number[] {
  const own = line.getBoundingClientRect();
  return [...line.querySelectorAll("*")].slice(0, 60).flatMap((part) => {
    const box = part.getBoundingClientRect();
    return [box.left - own.left, box.top - own.top, box.width, box.height];
  });
}
const alike = (one: number[], other: number[]) =>
  one.every((value, index) => Math.abs(value - (other[index] ?? Infinity)) < 1.5);

/**
 * A line that left (approved, done, taken away by someone else) fades where it stood, and what was
 * under it closes up; a new one fades in. The old places are read by putting the lost lines back for
 * the length of this function, before anything is painted.
 */
function relist(list: Element, gone: Map<HTMLElement, Node | null>, came: Element[]): void {
  const lines = [...list.children];
  const stayed = lines.filter((line) => !came.includes(line));
  // Show all (its own line leaves): what comes into sight comes in; the tap itself has moved what stood below (`onClick`).
  if (came.length > 12 && gone.size <= 1 && stayed.length > 0 && answersTap()) {
    came
      .slice(0, 40)
      .filter(onScreen)
      .forEach((line) => fadeIn(line));
    return;
  }
  if (stayed.length === 0 || lines.length > MANY || gone.size > 5 || came.length > 12) return;
  if (!onScreen(list)) return;
  const under = following(list);
  const hidden = came.map((line) => {
    const { style } = line as HTMLElement;
    const display = style.display;
    style.display = "none";
    return () => (style.display = display);
  });
  for (const [line, next] of [...gone].reverse()) {
    list.insertBefore(line, next !== null && next.parentNode === list ? next : null);
  }
  const before = placesOf([...stayed, ...under]);
  const lost = [...gone.keys()].map((line) => ({
    line,
    box: line.getBoundingClientRect(),
    shape: shapeOf(line),
  }));
  const look = getComputedStyle(list).listStyle;
  for (const line of gone.keys()) line.remove();
  for (const show of hidden) show();
  glide(before);
  for (const line of came) fadeIn(line);
  for (const { line, box, shape } of lost) {
    if (box.height === 0 || box.bottom < 0 || box.top > window.innerHeight) continue;
    const ghost = document.createElement(list.tagName);
    ghost.setAttribute("aria-hidden", "true");
    ghost.setAttribute("data-slot", LAYER);
    ghost.setAttribute("inert", "");
    ghost.style.listStyle = look;
    // A picture is nobody's line any more, nor are the lines in it (a fold that leaves with its own).
    for (const one of [line, ...line.querySelectorAll("li")]) one.removeAttribute("data-slot");
    line.style.cssText += `;position:absolute;margin:0;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
    ghost.append(line);
    document.body.append(ghost);
    // Its look came from its list (a laptop's columns in Claims): then it is simply gone, as before.
    if (!alike(shapeOf(line), shape)) ghost.remove();
    else leave(ghost, [{ opacity: 1 }, { opacity: 0 }], MOTION.fast);
  }
}

/* ── A window that is simply gone ───────────────────────────────────────────────────────────── */

const WINDOW = '[role="dialog"], [role="alertdialog"], [data-slot$="-overlay"]';
/** The same, whatever is left of it. */
const WINDOW_GONE = `${WINDOW}, .bg-popover`;
/** How far the parts of a window are scrolled: a window taken away and put back starts at its top. */
const scrolled = new WeakMap<Element, number>();

function onScroll({ target }: Event): void {
  if (target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]')) {
    scrolled.set(target, target.scrollTop);
    // Nothing in it stands any more where the finger found it.
    for (const [open, room] of rooms) if (open.contains(target)) room.stale = true;
  }
}

/**
 * The last click, the control its label stands for, the page it was made on (null for a control that only changes
 * the view: End of day's ‹ and › have addresses of their own), and whether a window has gone since.
 */
let clicked = {
  x: 0,
  y: 0,
  at: -Infinity,
  echo: null as Element | null,
  page: null as Element | null,
};
/** The page on the screen: another element for another page, the same one for its tabs and views (`routeKey`). */
const pageNow = () => document.querySelector(TAP_OUTLINE) ?? document.querySelector(ROUTE);
let went = false;
const DOUBLE_MS = 250;
/**
 * Longer where the first tap brought another page: two clicks on "‹ Back" 0.27 to 0.35 s apart still went on to Today
 * (the owner's walk, 2 Jan 2027). Phones call two taps one double tap up to 0.3 s (Android) and 0.35 s (iPhone).
 */
const NEXT_PAGE_MS = 400;
const DOUBLE_PX = 24;
/**
 * A press this soon after a click, on the same spot, is the second tap of a double tap. By the events' own
 * times, when the finger was there: what the click set off may keep a slow phone busy far longer than that,
 * and a second Approve would then reach the next person's day (25 Dec 2026).
 */
const secondOfTwo = (event: MouseEvent, within = DOUBLE_MS) =>
  event.timeStamp - clicked.at < within &&
  // A label's click comes again on its control, by the browser: the same tap.
  event.timeStamp !== clicked.at &&
  (event.type !== "click" || clicked.echo === null || event.target !== clicked.echo) &&
  clicked.at > personsBack.at &&
  Math.hypot(event.clientX - clicked.x, event.clientY - clicked.y) < DOUBLE_PX;
/**
 * Another page stands where the last click was made, and this is on it: "‹ Back" tapped twice met the red M, which
 * opens Today (2 Jan 2027). The bars were there before, so theirs is no tap on something that has just come.
 */
const onNextPage = (event: MouseEvent) =>
  secondOfTwo(event, NEXT_PAGE_MS) &&
  clicked.page !== null &&
  pageNow() !== clicked.page &&
  !(event.target instanceof Element && event.target.closest(BARS) !== null);
/** A window on its way out, by itself or as a picture (`seeOut`). */
const CLOSING = '[data-leaving], [data-slot$="-overlay"][data-state="closed"]';
/** All that follows a press that was held back is held back with it: its lift, its click, the cursor. */
let deaf = false;
function hold(event: Event, back: boolean): void {
  if (deaf !== back) document.documentElement.toggleAttribute(HELD_BACK, back);
  deaf = back;
  if (back) event.stopImmediatePropagation();
}

/**
 * A finger while a window still comes in ends its movement too. The second tap of a double tap does no
 * more than that: it would act on what the first one opened, close it from beside it, or, where a window
 * has just closed, reach the line under it. Nor does it reach the page that the first one opened.
 */
function settleWindow(event: PointerEvent, closing: boolean): void {
  hold(event, false);
  const second = secondOfTwo(event);
  if ((second && (closing || went)) || onNextPage(event)) return hold(event, true);
  const coming = [...document.querySelectorAll<HTMLElement>(WINDOW)]
    .filter((node) => node.dataset["state"] === "open")
    .flatMap((node) => node.getAnimations())
    .filter((one) => one instanceof CSSAnimation && one.playState === "running");
  if (coming.length === 0) return;
  const inside =
    event.target instanceof Element &&
    event.target.closest('[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]');
  for (const animation of coming) {
    if (inside && !second) standStill(animation);
    else animation.finish();
  }
  if (second) hold(event, true);
}

/**
 * Between a press and its click: no cursor in a field, no menu that opens on the lift. The window may start
 * to close only after the second press went down in it: what follows would then meet what is under it.
 */
function onDeaf(event: Event): void {
  if (!deaf && event instanceof MouseEvent && fallsThrough(event)) hold(event, true);
  if (!deaf) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

const fallsThrough = (event: MouseEvent) =>
  onNextPage(event) || (secondOfTwo(event) && (went || document.querySelector(CLOSING) !== null));

/**
 * A click made while the browser takes its picture of the old page and the new one is put in its place. It hits
 * nothing on the page then: it lands on `<html>` (4 of 52 on a laptop, 25 Dec 2026). The side menu, the
 * phone's bar, a laptop's bell and photo stand through the change, so a tap on one of theirs is made again once the
 * new page stands: once, only on what lay under the finger
 * at the click and lies there still. Never on a page, which has changed; nor the second half of a double tap, a
 * click with a key held, one whose press went down elsewhere, or one made before another press.
 */
let missed: object | null = null;

function keepMissed(event: MouseEvent): void {
  const page = oldPage;
  if (page === null || stands || event.target !== document.documentElement) return;
  if (event.detail !== 1 || event.button !== 0 || secondOfTwo(event)) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const { clientX: x, clientY: y } = event;
  if (Math.hypot(x - pressedAt.x, y - pressedAt.y) > DOUBLE_PX) return;
  // A window over the bars takes their taps.
  if (document.querySelector(`${WINDOW}, [role="menu"], [role="listbox"]`) !== null) return;
  const under = [...document.querySelectorAll<HTMLElement>("a[href], button")].filter((node) => {
    const box = node.getBoundingClientRect();
    return (
      x >= box.left &&
      x < box.right &&
      y >= box.top &&
      y < box.bottom &&
      node.closest(BARS) !== null
    );
  });
  if (under.length === 0) return;
  const mine = (missed = {});
  const again = () => {
    // Another press has come since: that one counts.
    if (mine !== missed) return;
    missed = null;
    const now = document.elementFromPoint(x, y)?.closest<HTMLElement>("a[href], button");
    if (now && under.includes(now)) {
      land();
      now.click();
    }
  };
  // Out of the change itself, once React has heard that it is over.
  page.ready.then(
    () => window.setTimeout(again, 0),
    () => window.setTimeout(again, 0),
  );
}

/** Every click, first of all: what was held back stays so, and what stood still for it goes on. */
function onAnyClick(event: MouseEvent): void {
  if (event.detail > 0 && (deaf || fallsThrough(event))) {
    hold(event, false);
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  keepMissed(event);
  // A key's click has no place a finger could come back to.
  if (event.detail > 0) {
    const label = event.target instanceof Element ? event.target.closest("label") : null;
    const echo = label?.control === event.target ? null : (label?.control ?? null);
    const view =
      event.target instanceof Element && event.target.closest(`[${VIEW_LINK_ATTRIBUTE}]`) !== null;
    clicked = {
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
      echo,
      page: view ? null : pageNow(),
    };
  }
  went = false;
  letGo();
}

let pressedAt = { x: 0, y: 0 };
/** A press that turns into a pull (a phone's list of choices swiped away): the sheet follows the finger. */
function onPull(event: PointerEvent): void {
  if (held.size === 0) return;
  if (Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) > 8) letGo();
}

/**
 * Many windows are closed by their owner taking them away whole, so their own way out never played.
 * Each is put back as a picture, closed, where it stood (its veil under it, a question over its form),
 * and plays it: the same one as a window that closes by itself.
 */
function seeOutAll(gone: Map<HTMLElement, Node | null>, came: HTMLElement[]): void {
  // The phone's own swipe back has shown them leaving already.
  if (performance.now() - swipedBack < 300) return;
  // One that has taken their place already stands above them.
  const above = came.find((node) => node.matches(WINDOW)) ?? null;
  for (const [node, after] of [...gone].reverse()) {
    let next = after;
    while (next !== null && next.parentNode === null && gone.has(next as HTMLElement))
      next = gone.get(next as HTMLElement) ?? null;
    seeOut(node, next?.parentNode === document.body ? next : above);
  }
}
let swipedBack = -Infinity;

function seeOut(node: HTMLElement, before: Node | null): void {
  if (!node.matches(WINDOW) || node.getAttribute("data-state") !== "open") return;
  node.setAttribute("data-state", "closed");
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("inert", "");
  node.removeAttribute("role");
  node.removeAttribute("id");
  node.setAttribute("data-leaving", "");
  document.body.insertBefore(node, before);
  for (const scroller of [node, ...node.querySelectorAll("*")]) {
    const top = scrolled.get(scroller);
    if (top !== undefined) scroller.scrollTop = top;
  }
  const [animation] = node.getAnimations().filter((one) => one instanceof CSSAnimation);
  if (animation === undefined) return node.remove();
  leaving.add(node);
  const over = () => {
    leaving.delete(node);
    node.remove();
  };
  animation.finished.then(over, over);
}

/**
 * A window that closes because what it was about is gone (a person's day in Approvals) empties in the same
 * moment, and an empty little card would leave. What it held stays in it as a picture until it is gone.
 */
function stayFull(place: Element, gone: Map<HTMLElement, Node | null>, words: Text[]): void {
  if (gone.size + words.length === 0) return;
  const closing = place.closest(WINDOW);
  if (closing?.getAttribute("data-state") !== "closed" || closing.hasAttribute("data-leaving"))
    return;
  if (!closing.getAnimations().some((one) => one instanceof CSSAnimation)) return;
  // Alone in its line, as a title is: React writes the next one over it.
  if (place.childNodes.length === 0 && gone.size === 0) place.append(...words);
  for (const [node, after] of [...gone].reverse()) {
    // Put back once already, and taken away by a touch.
    if (node.hasAttribute("data-leaving")) continue;
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("inert", "");
    node.setAttribute("data-leaving", "");
    place.insertBefore(node, after?.parentNode === place ? after : null);
    // A touch or a key takes it away (`land`), before the window could be opened again with something else.
    leaving.add(node);
  }
  // Gone with its window: nothing is under way any more then.
  const over = () => {
    for (const node of gone.keys()) leaving.delete(node);
  };
  for (const animation of closing.getAnimations()) animation.finished.then(over, over);
}

/* ── A window that changes its size while it stands ─────────────────────────────────────────── */

const OPEN_WINDOW = ':is([role="dialog"], [role="alertdialog"])[data-state="open"]';
/**
 * The windows that go to another size in one movement, each looked at frame by frame: New and Edit task, those
 * that ask for a reason, a leave, a deliverable. The others change at once. One more is marked once it was
 * looked at too, on a laptop and on a phone.
 */
const GROWS = `${OPEN_WINDOW}[data-grows]`;
/** Read as one, never looked into: what is in them keeps its place in them. */
const WHOLE =
  "a, button, input, textarea, select, label, legend, p, h1, h2, h3, h4, svg, img, [role]";
/** Controls as wide as their column: their edge goes with the window's. */
const FIELDS = 'input, textarea, [role="combobox"], [data-slot="select-trigger"]';
/** Keys that belong to writing a word: a capital, an accent, a phone's keyboard, a browser that fills in. */
const WRITING = ["Shift", "CapsLock", "AltGraph", "Dead", "Process", "Unidentified"];
const writes = ({ key, isComposing, target }: Partial<KeyboardEvent>) =>
  target instanceof Element &&
  target.matches("input, textarea, [contenteditable]") &&
  (key === undefined || isComposing === true || key.length === 1 || WRITING.includes(key));

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** A window and its parts as they stand, and what they are still on their way from. */
interface Room {
  parts: Map<Element, Spot>;
  way: { from: Map<Element, Spot>; edge: Animation } | null;
  /** Scrolled since: the places say nothing any more. */
  stale?: boolean;
}
const rooms = new Map<Element, Room>();

/** Where a window's parts stand. Only while none of them moves; `known`: what is new is read as one. */
function partsOf(open: Element, known?: Map<Element, Spot>): Map<Element, Spot> {
  const parts = new Map<Element, Spot>();
  const queue: Element[] = [open];
  for (let part = queue.shift(); part !== undefined && parts.size < 160; part = queue.shift()) {
    const { left, top, width, height } = part.getBoundingClientRect();
    if (width === 0 || height === 0) {
      // A form around the whole window has no box of its own; what is in it does.
      if (getComputedStyle(part).display === "contents") queue.push(...part.children);
      continue;
    }
    parts.set(part, { left, top, width, height });
    if (known !== undefined && !known.has(part)) continue;
    if (part === open || !part.matches(WHOLE)) queue.push(...part.children);
  }
  return parts;
}

/** Read at every press and key, with nothing moving, so that what they change has a place to come from. */
function measureWindows(): void {
  rooms.clear();
  if (calm() || held.size > 0) return;
  for (const open of document.querySelectorAll(GROWS)) {
    rooms.set(open, { parts: partsOf(open), way: null });
  }
}

/** A window's foot with a ground of its own covers what it passes; on a laptop it often has none. */
const covers = (part: Element) => {
  const foot = part.closest('[data-slot="dialog-footer"]');
  return (
    foot !== null && !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(foot).backgroundColor)
  );
};
const crosses = (a: Spot, b: Spot) =>
  a.left < b.left + b.width - 1 &&
  b.left < a.left + a.width - 1 &&
  a.top < b.top + b.height - 1 &&
  b.top < a.top + a.height - 1;

/** The window has its own ground and edge again: at once, a panel would let them ease in from nothing. */
function ownLook(open: HTMLElement): void {
  const { transition } = open.style;
  open.style.setProperty("transition", "none", "important");
  open.removeAttribute("data-growing");
  void getComputedStyle(open).backgroundColor;
  open.style.transition = transition;
}

/** A window that grows is what it was going to be: its place or its room has changed (a keyboard, a scroll). */
function stopGrowing(): void {
  for (const animation of [...growing]) animation.cancel();
  growing.clear();
}

const between = (from: Spot, to: Spot, part: number): Spot => ({
  left: from.left + (to.left - from.left) * part,
  top: from.top + (to.top - from.top) * part,
  width: from.width + (to.width - from.width) * part,
  height: from.height + (to.height - from.height) * part,
});

/**
 * A window that grows or shrinks (New task, once its type is chosen: "It should expand very smoothly and
 * should have a premium feel", owner, 25 Dec 2026). Its content is laid out once, at its last size. Its edges
 * go there in one movement: a plate with the window's own ground, corners and shadow has the size of that
 * moment, and the window is cut to it. What stood in it goes with them, what is new comes in.
 */
function grow(open: Element, came: HTMLElement[]): void {
  const run = (element: Element, frames: Keyframe[], after?: () => void) => {
    const known = new Set(moving);
    move(element, frames, MOTION.slow, after === undefined ? {} : { after });
    for (const animation of moving) if (!known.has(animation)) growing.add(animation);
  };
  const room = rooms.get(open);
  if (room === undefined || !(open instanceof HTMLElement) || calm()) return stopGrowing();
  const comeIn = (inTheWay: (node: Element) => boolean = () => false) => {
    for (const node of came) {
      if (node.isConnected && node.parentElement?.closest("button, label, summary") === null) {
        // Where something still passes it is seen once that has nearly gone: never two texts on one spot.
        const late = inTheWay(node) ? [{ opacity: 0, offset: 0.9 }] : [];
        run(node, [{ opacity: 0 }, ...late, {}]);
      }
    }
  };
  // Something small in it on the way, its size still the same: the movement goes on.
  const last = room.parts.get(open);
  if (room.way !== null && room.way.edge.playState !== "running") room.way = null;
  if (room.way !== null && last !== undefined) {
    const { width, height } = open.getBoundingClientRect();
    if (Math.abs(last.width - width) < 1 && Math.abs(last.height - height) < 1) return comeIn();
  }
  if (room.stale === true) {
    rooms.delete(open);
    return stopGrowing();
  }
  // Changed again on its way: on from where everything is seen now.
  const far = room.way?.edge.effect?.getComputedTiming().progress ?? 1;
  const seen = new Map(
    [...room.parts].map(([part, to]) => [part, between(room.way?.from.get(part) ?? to, to, far)]),
  );
  if (room.way !== null) {
    // What is coming in goes on coming in.
    for (const animation of [...growing]) {
      const frames = (animation.effect as KeyframeEffect).getKeyframes();
      if (frames.some((frame) => "opacity" in frame)) continue;
      animation.cancel();
      growing.delete(animation);
    }
    // Its own look again, to be read.
    ownLook(open);
  }
  const parts = partsOf(open, seen);
  const was = seen.get(open);
  const is = parts.get(open);
  rooms.set(open, { parts, way: null });
  if (was === undefined || is === undefined) return;
  // The same window as before: what is in it is where it is now (a list in another order, an answer that came).
  // What a tap folds in it is that tap's own (`onClick`).
  const same =
    Math.abs(was.width - is.width) < 2 &&
    Math.abs(was.height - is.height) < 2 &&
    Math.hypot(was.left - is.left, was.top - is.top) < 2;
  if (same) {
    if (answersTap()) comeIn();
    return;
  }
  const [up, down] = [was.top - is.top, was.top + was.height - is.top - is.height];
  // Read before anything in it is moved: what is on its way would count as what it holds.
  const scrolls =
    open.scrollHeight > open.clientHeight + 1 || open.scrollWidth > open.clientWidth + 1;
  const start = moving.size;
  /** Where each part is seen now, the new ones too. */
  const from = new Map(seen);
  /** How far a part is seen from its place, and so all that is in it. */
  const off = new Map<Element, { x: number; y: number }>();
  for (const [part, to] of parts) {
    if (part === open) continue;
    let over: Element | null = part.parentElement;
    while (over !== null && over !== open && !off.has(over)) over = over.parentElement;
    const carried = (over === null ? undefined : off.get(over)) ?? { x: 0, y: 0 };
    const stood = seen.get(part);
    // A new part comes with the one it stands under, or it would lie over it on the way.
    const above = part.previousElementSibling;
    // Elsewhere in the window than it was, not only pushed by its edges: it is simply there.
    const pushed =
      stood !== undefined &&
      Math.min(Math.abs(stood.top - to.top - up), Math.abs(stood.top - to.top - down)) <= FAR_PX;
    const mine = pushed
      ? { x: stood.left - to.left, y: stood.top - to.top }
      : ((above === null || stood !== undefined ? undefined : off.get(above)) ?? carried);
    if (stood === undefined)
      from.set(part, { ...to, left: to.left + mine.x, top: to.top + mine.y });
    off.set(part, mine);
    const [x, y] = [mine.x - carried.x, mine.y - carried.y];
    if (Math.hypot(x, y) >= 1) run(part, [{ transform: `translate(${x}px, ${y}px)` }, {}]);
    // Only wider: one still wider than its place would push that, and the window's whole layout, apart.
    if (stood !== undefined && to.width - stood.width >= 1 && part.matches(FIELDS)) {
      run(part, [{ width: `${stood.width}px` }, { width: `${to.width}px` }]);
    }
  }
  comeIn((node) => {
    const to = parts.get(node);
    const by = off.get(node);
    if (to === undefined || by === undefined) return false;
    const spot = { ...to, left: to.left + by.x, top: to.top + by.y };
    return [...parts].some(([part, last]) => {
      const { x, y } = off.get(part) ?? { x: 0, y: 0 };
      const now = { ...last, left: last.left + x, top: last.top + y };
      return (
        seen.has(part) &&
        Math.hypot(x, y) >= 1 &&
        !part.contains(node) &&
        (part.childElementCount === 0 || part.matches(WHOLE)) &&
        crosses(now, spot) &&
        !covers(part)
      );
    });
  });
  edges(open, was, is, scrolls, run);
  const [edge] = [...moving].slice(start);
  if (edge !== undefined) rooms.set(open, { parts, way: { from, edge } });
}

function edges(
  open: HTMLElement,
  was: Spot,
  is: Spot,
  scrolls: boolean,
  run: (element: Element, frames: Keyframe[], after?: () => void) => void,
): void {
  const look = getComputedStyle(open);
  const round = `${look.borderTopLeftRadius} ${look.borderTopRightRadius} ${look.borderBottomRightRadius} ${look.borderBottomLeftRadius}`;
  const plate = document.createElement("div");
  plate.setAttribute("aria-hidden", "true");
  plate.setAttribute("data-slot", LAYER);
  plate.setAttribute("data-ground", "");
  const px = (spot: Spot) => ({
    left: `${spot.left}px`,
    top: `${spot.top}px`,
    width: `${spot.width}px`,
    height: `${spot.height}px`,
  });
  Object.assign(plate.style, px(is), {
    inset: "auto",
    left: `${is.left}px`,
    top: `${is.top}px`,
    boxSizing: "border-box",
    zIndex: look.zIndex,
    background: look.background,
    border: look.border,
    borderRadius: round,
    boxShadow: look.boxShadow,
    backdropFilter: look.backdropFilter,
    contain: "layout style",
    overflow: "visible",
  });
  document.body.insertBefore(plate, open);
  open.setAttribute("data-growing", scrolls ? "scrolls" : "");
  leaving.add(plate);
  const over = () => {
    leaving.delete(plate);
    plate.remove();
    // Another movement of the same window has its own plate by now.
    if (open.previousElementSibling?.hasAttribute("data-ground") !== true) ownLook(open);
  };
  run(plate, [px(was), px(is)]);
  const cut = [
    was.top - is.top,
    is.left + is.width - was.left - was.width,
    is.top + is.height - was.top - was.height,
    was.left - is.left,
  ];
  run(
    open,
    [
      { clipPath: `inset(${cut.map((side) => `${side}px`).join(" ")} round ${round})` },
      { clipPath: `inset(0px round ${round})` },
    ],
    over,
  );
}

/* ── The chosen tab's plate glides to it ────────────────────────────────────────────────────── */

const CHOSEN = ["aria-current", "aria-selected", "aria-pressed", "aria-checked"];
const chosen = (tab: Element) =>
  CHOSEN.some((name) => tab.hasAttribute(name) && tab.getAttribute(name) !== "false");

/** The tab whose plate went at its tap: when its page has come there is nothing left to glide. */
let early: Element | null = null;

/** A record's tab takes the mark at the tap (`marked:`), while its page is still on its way: so its plate goes then. */
function handOver(to: Element): void {
  if (!to.hasAttribute(NAV_TARGET_ATTRIBUTE)) {
    // The tap went nowhere: the mark is back where it was.
    if (early === to && !chosen(to)) early = null;
    return;
  }
  const bar = to.parentElement;
  if (!(to instanceof HTMLElement) || bar?.matches('nav[data-slot$="-tabs"]') !== true) return;
  const from = [...bar.children].find(chosen);
  if (from === undefined || from === to) return;
  // With the frame, whose places have to be worked out anyway: never in the middle of the tap.
  requestAnimationFrame(() => {
    if (!to.hasAttribute(NAV_TARGET_ATTRIBUTE)) return;
    if (slidePlate(from, to) && !chosen(to)) early = to;
  });
}

function glidePlate(changed: Set<Element>): void {
  for (const to of changed) {
    if (!(to instanceof HTMLElement) || !chosen(to)) continue;
    const from = [...changed].find(
      (tab) => tab !== to && !chosen(tab) && tab.parentElement === to.parentElement,
    );
    if (from === undefined) continue;
    if (early !== to) slidePlate(from, to);
    early = null;
  }
}

function slidePlate(from: Element, to: HTMLElement): boolean {
  if (!to.isConnected || to.hasAttribute("data-plate")) return false;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (end.width === 0 || start.width === 0 || Math.abs(start.top - end.top) > 2) return false;
  to.setAttribute("data-plate", "read");
  const style = getComputedStyle(to);
  const own = getComputedStyle(to, "::before").content;
  const plate = { fill: style.background, shadow: style.boxShadow };
  // No plate of its own (the menu's line, a plain link), or its ::before is taken: as before.
  if (/^rgba\(0, 0, 0, 0\) none/.test(plate.fill) || own !== "none") {
    to.removeAttribute("data-plate");
    return false;
  }
  to.style.setProperty("--plate", plate.fill);
  to.style.setProperty("--plate-shadow", plate.shadow);
  to.setAttribute("data-plate", "");
  const animation = to.animate(
    [
      // Its real edges, not a stretch: its corners stay the tab's own all the way.
      { left: `${start.left - end.left}px`, right: `${end.right - start.right}px` },
      { left: "0px", right: "0px" },
    ],
    { duration: MOTION.base, easing: MOTION_EASE, pseudoElement: "::before" },
  );
  moving.add(animation);
  const over = () => {
    moving.delete(animation);
    // Its own plate back while nothing on it may ease, or `pressable` would fade it in anew.
    to.setAttribute("data-plate", "read");
    void getComputedStyle(to).backgroundColor;
    to.removeAttribute("data-plate");
    to.style.removeProperty("--plate");
    to.style.removeProperty("--plate-shadow");
  };
  animation.finished.then(over, over);
  return true;
}

/* ── Watching ───────────────────────────────────────────────────────────────────────────────── */

const element = (node: Node): node is HTMLElement => node instanceof HTMLElement;
const isOutline = (node: Element) => node.matches(OUTLINE) || node.querySelector(OUTLINE) !== null;

/** A window, not its picture, has been taken off the page. */
const lostWindow = ({ removedNodes }: MutationRecord) =>
  [...removedNodes].some(
    (node) => element(node) && node.matches(WINDOW_GONE) && !node.hasAttribute("data-leaving"),
  );

/** What left a place, with what stood after it, and what came to it. */
interface Changed {
  gone: Map<HTMLElement, Node | null>;
  came: HTMLElement[];
  /** Bare words it lost: a window's title. */
  words: Text[];
}

function onChange(records: MutationRecord[]): void {
  if (records.some((record) => record.target === document.body && lostWindow(record))) went = true;
  if (calm()) return;
  const tabs = new Set<Element>();
  const places = new Map<Node, Changed>();
  for (const record of records) {
    if (record.type === "attributes") {
      if (record.attributeName === NAV_TARGET_ATTRIBUTE) {
        handOver(record.target as Element);
        continue;
      }
      tabs.add(record.target as Element);
      continue;
    }
    const place =
      places.get(record.target) ?? ({ gone: new Map(), came: [], words: [] } as Changed);
    places.set(record.target, place);
    for (const [index, node] of record.removedNodes.entries()) {
      const after = record.removedNodes[index + 1] ?? record.nextSibling;
      if (element(node)) place.gone.set(node, after);
      else if (node instanceof Text) place.words.push(node);
    }
    for (const node of record.addedNodes) if (element(node)) place.came.push(node);
  }
  if (tabs.size > 1 && tabs.size <= MANY) glidePlate(tabs);
  const main = document.getElementById("main");
  const grown = new Map<Element, HTMLElement[]>();
  for (const [target, { gone, came, words }] of places) {
    // Moved, not gone and not new (a line dragged to its place has its own movement).
    const moved = new Set([...gone.keys()].filter((node) => node.isConnected));
    for (const node of moved) gone.delete(node);
    const here = came.filter((node) => node.parentNode === target && !moved.has(node));
    if (target === document.body) {
      seeOutAll(gone, here);
      continue;
    }
    if (here.length === 0) stayFull(target as Element, gone, words);
    const open = target instanceof Element ? target.closest(GROWS) : null;
    if (open !== null) grown.set(open, [...(grown.get(open) ?? []), ...here]);
    if (main === null || !main.contains(target) || !target.isConnected) continue;
    change(target as Element, gone, here);
  }
  for (const [open, came] of grown) grow(open, came);
  // What was put back and taken away again to be measured is no change.
  watcher.takeRecords();
}

function change(target: Element, gone: Map<HTMLElement, Node | null>, came: HTMLElement[]): void {
  const lost = [...gone.keys()];
  const outlines = lost.filter(isOutline);
  const fresh = came.filter(isOutline);
  // An outline is read once it stands on the screen.
  if (fresh.length > 0) {
    requestAnimationFrame(() => {
      draw(fresh.filter((outline) => outline.isConnected));
    });
  }
  // The page itself: `keepOldPage` has it. The outline a tap drew over it (`TaskTapSkeleton`) gives
  // way to the route's own.
  if (target.id === "main") {
    // The page itself was the tap's answer: what changes on it much later is not.
    if (tap?.answered === 0 && window.location.pathname !== tap.path)
      tap.answered = performance.now();
    const drawn = lost.find((node) => node.dataset["slot"] === "tap-skeleton")?.firstElementChild;
    const page = document.querySelector(ROUTE)?.firstElementChild;
    if (drawn && page) reveal([drawn], [page]);
    // That outline itself comes at once, as it did: it is there because the router was slow, and
    // keeping the list in sight behind it cost a slow machine another 180 ms.
    return;
  }
  if (outlines.length > 0 && came.length > 0) return reveal(lost, came);
  if (target.matches("ul, ol") && lost.length + came.length > 0) return relist(target, gone, came);
  // What changes inside a control is its answer to the finger (a tick, "Saving…"): at once.
  if (target.closest("button, label, summary") !== null) return;
  const answers = answersTap();
  // A tab's page: the old part gave way to a new one, or to its outline.
  if (lost.length > 0 && came.length > 0 && (fresh.length > 0 || answers)) {
    came
      .filter(onScreen)
      .slice(0, 12)
      .forEach((node) => fadeIn(node));
  } else if (answers && came.length > 0 && came.length <= 12) {
    came.filter(onScreen).forEach((node) => fadeIn(node));
  }
}

let watcher: MutationObserver;
let installed = false;

export function installSoftMotion(): void {
  if (installed || typeof Element.prototype.animate !== "function") return;
  installed = true;
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  less = query.matches;
  query.addEventListener("change", () => {
    less = query.matches;
    land();
  });
  const laptop = window.matchMedia("(width >= 48rem)");
  wide = laptop.matches;
  laptop.addEventListener("change", () => (wide = laptop.matches));
  keepOldPage();
  watcher = new MutationObserver(onChange);
  watcher.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [...CHOSEN, NAV_TARGET_ATTRIBUTE],
  });
  window.addEventListener("pointerdown", onPress, { capture: true, passive: true });
  for (const type of ["pointerup", "mousedown", "mouseup", "touchend"] as const) {
    window.addEventListener(type, onDeaf, { capture: true, passive: false });
  }
  window.addEventListener("wheel", () => land(), { capture: true, passive: true });
  window.addEventListener(
    "keydown",
    (event) => {
      land(null, writes(event));
      if (growing.size === 0) measureWindows();
    },
    { capture: true, passive: true },
  );
  // Something typed in between: the next tap is one of its own.
  for (const type of ["keydown", "input"] as const) {
    window.addEventListener(type, () => (clicked.at = -Infinity), { capture: true, passive: true });
  }
  // A finger's click comes a moment after it lifts; without one (a scroll, a swipe) it is over too.
  for (const type of ["pointerup", "pointercancel"] as const) {
    window.addEventListener(
      type,
      () => {
        if (held.size > 0) lifting = window.setTimeout(letGo, 60);
      },
      { capture: true, passive: true },
    );
  }
  window.addEventListener("click", onAnyClick, { capture: true });
  // The places are the screen's: another screen (a phone's keyboard comes or goes) has others.
  for (const screen of [window, window.visualViewport]) {
    screen?.addEventListener("resize", () => {
      stopGrowing();
      rooms.clear();
    });
  }
  window.addEventListener("pointermove", onPull, { capture: true, passive: true });
  // The browser's own Back in the middle of a page change. Not before the page stands: that step back is
  // the change itself (`slideBack`); nor a window on its way out: closing it steps back too.
  window.addEventListener("popstate", (event) => {
    if ((event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true)
      swipedBack = performance.now();
    // Until a first window opens, `overlay-history.ts` hears no step back, and none is a window's.
    const heard = (window as { [FIRST_ON_BACK]?: unknown })[FIRST_ON_BACK];
    if (!heard && !personsBack.tapped) personsBack.at = event.timeStamp;
    personsBack.tapped = false;
    if (oldPage === null || !stands) return;
    oldPage.skipTransition();
    oldPage = null;
    for (const animation of [...moving]) animation.cancel();
    moving.clear();
    for (const node of [...leaving]) if (node.getAttribute("data-slot") === LAYER) node.remove();
  });
  document.addEventListener("click", onClick, { capture: true });
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.documentElement.setAttribute("data-motion", "ready");
}
