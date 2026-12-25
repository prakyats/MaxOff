// Page inventory: what a person can press or read, as the page stands now. `readPage` runs **inside
// the page** (Playwright's `evaluate`), so it uses nothing from outside itself.

/**
 * @typedef {{
 *   kind: string,         // link, button, tab, field, choice, item, option, heading, column, text
 *   name: string,         // its accessible name, or the text
 *   to?: string,          // a link's address
 *   at: string[],         // the named parts it stands in, outermost first
 *   row: number,          // the row it stands in (0: none)
 *   slot: string,         // the nearest data-slot
 *   own?: string,         // its own data-slot or data-action
 *   ref?: number,         // data-inventory-ref, to press it
 *   opens?: boolean,      // it says itself that it opens something
 *   menu?: boolean,       // what it opens is a menu
 *   fold?: boolean,       // it folds a part of the page out, where it stands
 *   commits?: boolean,    // a submit or a solid commit button
 *   off?: boolean,        // disabled
 *   on?: boolean,         // chosen: a tab, a filter, a box
 *   seen?: string,        // the part of its name the eye reads, when the rest is only heard
 *   heard?: boolean,      // nothing of it is read by the eye: a picture's or an icon's own words
 *   shell?: boolean,      // part of the frame round every page
 * }} Thing
 */

/**
 * @param {{ inLayer: boolean, from?: number }} options `inLayer`: only the top open sheet, dialog, menu
 *   or list. `from`: the first number to mark a control with; a number used twice in one walk would
 *   point a later press at another control
 * @returns {{ layer: string | null, title: string, things: Thing[], next: number }}
 */
export function readPage({ inLayer, from = 1 }) {
  const LAYERS =
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';
  const CONTROL =
    'a[href], button, summary, input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], [role="option"], [role="slider"], [role="spinbutton"], [contenteditable="true"]';
  const NAMED =
    'section, [role="region"], nav, aside, form, fieldset, table, ul, ol, dl, details, [role="group"], [role="tabpanel"], [role="list"], [role="table"], [role="grid"], [role="search"], [role="toolbar"], [role="radiogroup"], [role="tablist"]';
  const ROW = 'li, tr, [role="row"], [role="listitem"], article, [data-slot$="-row"], dl > div';
  const SHELL =
    '[data-slot="sidebar"], [data-slot="top-bar"], [data-slot="bottom-nav"], nav[aria-label="Main"], [data-slot="push-banner"], [data-slot="offline-banner"]';

  const shown = (/** @type {Element} */ el) =>
    (el.checkVisibility
      ? el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: false })
      : true) && el.getClientRects().length > 0;
  const hidden = (/** @type {Element} */ el) =>
    el.closest('[aria-hidden="true"], [inert]') !== null;
  const tidy = (/** @type {string} */ text) =>
    text.replace(/[\s\u00a0\u2009\u202f\u200b]+/g, " ").trim();

  /** Text as read aloud: no aria-hidden part, a picture's own words. Blocks are set apart. */
  const textOf = (/** @type {Node} */ node) => {
    let out = "";
    const walk = (/** @type {Node} */ at) => {
      if (at.nodeType === Node.TEXT_NODE) {
        out += at.nodeValue ?? "";
        return;
      }
      if (!(at instanceof Element)) return;
      if (at.getAttribute("aria-hidden") === "true" || at.hasAttribute("hidden")) return;
      const tag = at.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE") return;
      if (tag === "IMG") {
        out += ` ${at.getAttribute("alt") ?? ""} `;
        return;
      }
      if (tag === "SVG" || tag === "svg") {
        out += ` ${at.getAttribute("aria-label") ?? at.querySelector("title")?.textContent ?? ""} `;
        return;
      }
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const label = at !== node ? at.getAttribute("aria-label") : null;
      if (label && at.getAttribute("role") === "img") {
        out += ` ${label} `;
        return;
      }
      const display = getComputedStyle(at).display;
      if (display === "none") return;
      const around = at.parentElement ? getComputedStyle(at.parentElement).display : "";
      const block =
        (!display.startsWith("inline") && display !== "contents") || /flex|grid/.test(around);
      if (block) out += " ";
      for (const child of at.childNodes) walk(child);
      if (block) out += " ";
    };
    walk(node);
    return tidy(out);
  };
  /** Words for a screen reader alone: a box of one pixel, cut to nothing. */
  const unseen = (/** @type {Element} */ el) => {
    const { width, height } = el.getBoundingClientRect();
    return width <= 1 && height <= 1;
  };
  const heardIn = (/** @type {Element} */ el) =>
    [...el.querySelectorAll(".sr-only")].filter(
      (inner) => unseen(inner) && !hidden(inner) && inner.closest("input, [role='img']") === null,
    );
  /** The text the eye sees. */
  const seenIn = (/** @type {Element} */ el) => {
    const parts = heardIn(el);
    if (parts.length === 0) return textOf(el);
    let text = "";
    const walk = (/** @type {Element} */ at) => {
      for (const child of at.childNodes) {
        if (child instanceof Element && parts.includes(child)) text += " ";
        else if (child instanceof Element && parts.some((part) => child.contains(part))) {
          text += " ";
          walk(child);
          text += " ";
        } else text += textOf(child) ? ` ${textOf(child)} ` : " ";
      }
    };
    walk(el);
    return tidy(text);
  };
  const byIds = (/** @type {string | null} */ ids) =>
    ids
      ? tidy(
          ids
            .split(/\s+/)
            .map((id) => {
              const el = document.getElementById(id);
              return el ? textOf(el) : "";
            })
            .join(" "),
        )
      : "";
  const nameOf = (/** @type {Element} */ el) => {
    const labelled = byIds(el.getAttribute("aria-labelledby"));
    if (labelled) return labelled;
    const label = tidy(el.getAttribute("aria-label") ?? "");
    if (label) return label;
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) {
      const labels = [...(el.labels ?? [])].map(textOf).filter(Boolean).join(" ");
      return (
        labels ||
        tidy(el.getAttribute("placeholder") ?? "") ||
        tidy(el.getAttribute("title") ?? "") ||
        (el instanceof HTMLInputElement && /^(submit|button|reset)$/.test(el.type)
          ? el.value
          : "") ||
        tidy(el.getAttribute("name") ?? "")
      );
    }
    // A choice's button says what is chosen, which is data: its label is its name.
    const written =
      el instanceof HTMLButtonElement ? [...el.labels].map(textOf).filter(Boolean) : [];
    if (written.length > 0) return written.join(" ");
    const text = textOf(el);
    if (text) return text;
    return tidy(el.getAttribute("title") ?? "");
  };
  const partName = (/** @type {Element} */ el) => {
    const labelled = byIds(el.getAttribute("aria-labelledby"));
    if (labelled) return labelled;
    const label = tidy(el.getAttribute("aria-label") ?? "");
    if (label) return label;
    if (el.matches("fieldset"))
      return textOf(el.querySelector("legend") ?? document.createTextNode(""));
    if (el.matches("table"))
      return textOf(el.querySelector("caption") ?? document.createTextNode(""));
    if (el.matches("details"))
      return textOf(el.querySelector("summary") ?? document.createTextNode(""));
    return "";
  };

  const layers = [...document.querySelectorAll(LAYERS)].filter(shown);
  // The last one drawn is on top; a popper's wrapper counts by what it holds.
  let top = /** @type {Element | null} */ (layers.at(-1) ?? null);
  if (top?.matches("[data-radix-popper-content-wrapper]")) {
    top =
      top.querySelector('[role="menu"], [role="listbox"], [role="dialog"], [role="tooltip"]') ??
      top;
    if (top.matches('[role="tooltip"]')) top = layers.at(-2) ?? null;
  }
  const root = inLayer ? top : document.body;
  if (!root) return { layer: null, title: "", things: [], next: from };

  /** @type {Thing[]} */
  const things = [];
  /** @type {Map<Element, number>} */
  const rows = new Map();
  let heading = "";
  let refs = from - 1;

  const placeOf = (/** @type {Element} */ el) => {
    /** @type {string[]} */
    const at = [];
    for (let up = el.parentElement; up && up !== root; up = up.parentElement) {
      if (!up.matches(NAMED)) continue;
      const name = partName(up);
      if (name && at.at(-1) !== name) at.push(name);
    }
    if (at.length === 0 && heading) at.push(heading);
    return at.reverse();
  };
  const rowOf = (/** @type {Element} */ el) => {
    const row = el.closest(ROW);
    if (!row || !root.contains(row) || row === root) return 0;
    const known = rows.get(row);
    if (known) return known;
    rows.set(row, rows.size + 1);
    return rows.size;
  };
  const slotOf = (/** @type {Element} */ el) => {
    let up = /** @type {Element | null} */ (el);
    for (let step = 0; up && step < 6; step += 1, up = up.parentElement) {
      const slot = up.getAttribute("data-slot");
      if (slot && !/^(button|button-label|input|label|select-value|badge)$/.test(slot)) return slot;
    }
    return "";
  };
  const plainWords = (/** @type {string} */ text) =>
    ` ${text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()} `;
  /** Its text piece by piece, set apart: "C0041.MP4" and "1.8 GB" are two words, not one. */
  const piecesOf = (/** @type {Element} */ el) => {
    const pieces = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let text = "";
    while (pieces.nextNode()) text += ` ${pieces.currentNode.nodeValue ?? ""}`;
    return text;
  };
  /** Whether the same words stand beside it for the eye alone: "1.8 GB · In Drive", said twice in the code. */
  const shownBeside = (/** @type {Element} */ el, /** @type {string} */ name) =>
    [...(el.closest(ROW) ?? el.parentElement ?? el).querySelectorAll('[aria-hidden="true"]')].some(
      (other) =>
        shown(other) &&
        !unseen(other) &&
        plainWords(name).trim() !== "" &&
        plainWords(piecesOf(other)).includes(plainWords(name)),
    );
  const add = (
    /** @type {Element} */ el,
    /** @type {string} */ kind,
    /** @type {string} */ name,
    /** @type {Partial<Thing>} */ more = {},
  ) => {
    /** @type {Pick<Thing, "seen" | "heard">} */
    const eye = {};
    if (kind !== "field" && kind !== "choice" && kind !== "select") {
      const seen = unseen(el) || el.closest(".sr-only") ? "" : seenIn(el);
      const eyeReads = (/** @type {string} */ text) => plainWords(seen).includes(plainWords(text));
      if (!eyeReads(name)) {
        // "Cut the teaser, Meera" with the name for a screen reader alone is read as "Cut the teaser".
        const rest = heardIn(el)
          .reduce((text, part) => text.replace(textOf(part), " "), name)
          .replace(/^[\s,·:;–-]+|[\s,·:;–-]+$/g, "");
        if (rest !== "" && rest !== name && eyeReads(rest)) eye.seen = tidy(rest);
        // "Show all 12" with "Leave requested" for a screen reader after it is read as "Show all 12".
        else if (seen !== "" && plainWords(name).includes(plainWords(seen))) eye.seen = seen;
        else if (!shownBeside(el, name)) eye.heard = true;
      }
    }
    const spot = { at: placeOf(el), row: rowOf(el), slot: slotOf(el) };
    const shell = !inLayer && el.closest(SHELL) ? { shell: true } : {};
    things.push({ kind, name, ...spot, ...shell, ...eye, ...more });
    // What only a screen reader hears of it, on its own.
    if (eye.seen !== undefined && !el.hasAttribute("aria-label"))
      for (const part of heardIn(el)) {
        const text = textOf(part);
        if (text) things.push({ kind: "text", name: text, ...spot, ...shell, heard: true });
      }
  };

  const kindOf = (/** @type {Element} */ el) => {
    const role = el.getAttribute("role");
    const tag = el.tagName;
    if (role === "tab") return "tab";
    if (role?.startsWith("menuitem")) return "item";
    if (role === "option") return "option";
    if (role === "switch" || role === "checkbox" || role === "radio") return "choice";
    if (role === "combobox" || tag === "SELECT") return "select";
    if (tag === "A" || role === "link") return "link";
    if (tag === "INPUT") {
      const type = /** @type {HTMLInputElement} */ (el).type;
      if (type === "checkbox" || type === "radio") return "choice";
      if (type === "submit" || type === "button" || type === "reset") return "button";
      return "field";
    }
    if (
      tag === "TEXTAREA" ||
      role === "slider" ||
      role === "spinbutton" ||
      el.hasAttribute("contenteditable")
    )
      return "field";
    return "button";
  };

  /** The tab, the filter or the view that is chosen as the page stands. */
  const isOn = (/** @type {Element} */ el) =>
    ["aria-selected", "aria-checked", "aria-pressed"].some(
      (state) => el.getAttribute(state) === "true",
    ) ||
    (el instanceof HTMLInputElement && /^(checkbox|radio)$/.test(el.type) && el.checked) ||
    // A view kept in the address; in the menu it only says which page this is.
    (/^(page|true)$/.test(el.getAttribute("aria-current") ?? "") && !el.closest(SHELL));
  /** A control's own lines of text: the first is its name, the others are facts of its row. */
  const lines = (/** @type {Element} */ el) => {
    /** @type {string[]} */
    const out = [];
    const walk = (/** @type {Element} */ at) => {
      if (at.getAttribute("aria-hidden") === "true" || at.hasAttribute("hidden")) return;
      if (at.tagName === "svg" || at.tagName === "SVG" || at.tagName === "IMG") {
        const text = textOf(at.parentElement === el || at === el ? at : at);
        const alt = at.getAttribute("alt") ?? at.getAttribute("aria-label") ?? "";
        if (tidy(alt)) out.push(tidy(alt));
        void text;
        return;
      }
      const own = [...at.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? "").trim() !== "",
      );
      if (own) {
        const text = textOf(at);
        if (text && shown(at)) out.push(text);
        return;
      }
      for (const child of at.children) walk(child);
    };
    walk(el);
    return out;
  };

  const visit = (/** @type {Element} */ el) => {
    if (
      el.tagName === "SCRIPT" ||
      el.tagName === "STYLE" ||
      el.tagName === "TEMPLATE" ||
      el.tagName === "NOSCRIPT"
    )
      return;
    if (
      el.hasAttribute("hidden") ||
      el.getAttribute("aria-hidden") === "true" ||
      el.hasAttribute("inert")
    )
      return;
    if (
      inLayer === false &&
      el.matches("[data-sonner-toaster], next-route-announcer, nextjs-portal")
    )
      return;
    if (!shown(el)) {
      // `display: contents` has no box of its own; its children may.
      if (getComputedStyle(el).display !== "contents") return;
    }
    if (el.matches(CONTROL)) {
      const kind = kindOf(el);
      refs += 1;
      el.setAttribute("data-inventory-ref", String(refs));
      const own = lines(el);
      const label = el.getAttribute("aria-label") ?? byIds(el.getAttribute("aria-labelledby"));
      const many =
        !label && own.length > 1 && (kind === "link" || kind === "button" || kind === "item");
      const variant = el.getAttribute("data-variant");
      const opensItself =
        el.hasAttribute("aria-haspopup") ||
        el.hasAttribute("data-opens") ||
        el.getAttribute("aria-expanded") === "false" ||
        kind === "select" ||
        kind === "tab" ||
        el.tagName === "SUMMARY";
      const submits =
        (el instanceof HTMLButtonElement && el.type === "submit" && el.form !== null) ||
        (el instanceof HTMLInputElement && el.type === "submit");
      const ownSlot = el.getAttribute("data-slot") ?? el.getAttribute("data-action") ?? "";
      // The first line that says something: a bell's count comes before its name.
      const main = own.find((line) => /[A-Za-z]{3}/.test(line)) ?? own[0] ?? "";
      add(el, kind, many ? main : nameOf(el), {
        ref: refs,
        ...(ownSlot && ownSlot !== "button" ? { own: ownSlot } : {}),
        ...(el instanceof HTMLAnchorElement ? { to: el.getAttribute("href") ?? "" } : {}),
        ...(opensItself ? { opens: true } : {}),
        ...(el.getAttribute("aria-haspopup") === "menu" ? { menu: true } : {}),
        // It folds a part of the page out, where it stands.
        ...((el.getAttribute("aria-expanded") === "false" &&
          !el.hasAttribute("aria-haspopup") &&
          el.getAttribute("role") !== "combobox") ||
        (el.tagName === "SUMMARY" && !el.closest("details")?.open)
          ? { fold: true }
          : {}),
        ...(submits ||
        ((variant === "primary" || variant === "danger" || variant === "approve") &&
          !el.hasAttribute("data-opens"))
          ? { commits: true }
          : {}),
        ...(el.matches(":disabled, [aria-disabled='true'], [data-disabled]") ? { off: true } : {}),
        // Which option of a form is chosen is the record's own, so data.
        ...(kind !== "option" && isOn(el) ? { on: true } : {}),
      });
      // What stands on it to be read, when its spoken name is another: "Everyone" on "Today's
      // attendance: everyone today".
      const spoken = plainWords(label ?? "");
      for (const line of many
        ? own.filter((line) => line !== main)
        : label
          ? own.filter((line) => el.closest(ROW) !== null || !spoken.includes(plainWords(line)))
          : [])
        add(el, "text", line);
      if (kind === "select") return;
      // A control inside a control (a row that is a link, with a button of its own).
      for (const inner of el.querySelectorAll(CONTROL))
        if (inner.closest(CONTROL) === inner && inner.parentElement?.closest(CONTROL) === el)
          visit(inner);
      return;
    }
    // A label over a hidden checkbox ("Show all 12"): it is what a person presses.
    if (
      el instanceof HTMLLabelElement &&
      el.control instanceof HTMLInputElement &&
      el.contains(el.control) &&
      el.control.classList.contains("sr-only")
    ) {
      refs += 1;
      el.setAttribute("data-inventory-ref", String(refs));
      add(el, "button", textOf(el), { ref: refs, opens: true });
      return;
    }
    if (/^H[1-6]$/.test(el.tagName) || el.getAttribute("role") === "heading") {
      const text = textOf(el);
      if (text) {
        add(el, "heading", text);
        heading = text;
      }
      for (const inner of el.querySelectorAll(CONTROL))
        if (inner.parentElement?.closest(CONTROL) === null) visit(inner);
      return;
    }
    if (el.matches('th, [role="columnheader"]')) {
      const text = nameOf(el);
      if (text) add(el, "column", text);
      for (const inner of el.querySelectorAll(CONTROL))
        if (inner.parentElement?.closest(CONTROL) === null) visit(inner);
      return;
    }
    // A figure and its label, read together: "Free now: 3".
    if (el.matches("dl > div, dl > li") && el.querySelector("dt") && el.querySelector("dd")) {
      const dt = el.querySelector("dt");
      const dd = el.querySelector("dd");
      if (dt && dd && el.querySelectorAll("dt").length === 1) {
        const label = textOf(dt);
        if (label) add(dt, "text", `${label}:`);
        for (const child of el.children) if (child !== dt) visit(child);
        return;
      }
    }
    const said =
      el.getAttribute("role") === "img" || el.tagName === "IMG"
        ? tidy(el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? "")
        : "";
    if (said) {
      add(el, "text", said);
      return;
    }
    const own = [...el.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? "").trim() !== "",
    );
    if (own && !hidden(el)) {
      const text = textOf(el);
      if (text) add(el, "text", text);
      for (const inner of el.querySelectorAll(CONTROL))
        if (inner.parentElement?.closest(CONTROL) === null) visit(inner);
      return;
    }
    for (const child of el.children) visit(child);
  };
  if (inLayer) for (const child of root.children) visit(child);
  else visit(root);
  const title = inLayer
    ? byIds(root.getAttribute("aria-labelledby")) ||
      tidy(root.getAttribute("aria-label") ?? "") ||
      textOf(root.querySelector("h1, h2, h3, [data-slot$='title']") ?? document.createTextNode(""))
    : textOf(
        document.querySelector('[data-slot="page-header"] h1, h1') ?? document.createTextNode(""),
      );
  return {
    layer: inLayer ? (root.getAttribute("role") ?? "layer") : null,
    title,
    things,
    next: refs + 1,
  };
}

/**
 * Resolves once the page has come to rest: nothing in it has changed for `calm` ms, nothing says it
 * is loading and nothing moves. False when that takes longer than `most`. After a press, `unlike` is
 * how the page stood before it: a sheet whose code comes with the first press shows a moment later, so
 * the page is not at rest until it stands otherwise, or `patience` ms have shown that nothing comes.
 * @param {{ calm: number, most: number, unlike?: string | undefined, patience?: number }} options
 * @returns {Promise<boolean>}
 */
export function comeToRest({ calm, most, unlike, patience = 0 }) {
  const begun = performance.now();
  /**
   * What the page still has to do, a timer that is no part of it (`work.mjs`), what the lock stopped,
   * and what the page says while it waits for that.
   */
  const own =
    /** @type {{ __inventoryWork?: () => number, __inventoryTimeout?: typeof setTimeout, __inventoryStopped?: string[], __inventoryNoAnswer?: string[] }} */ (
      /** @type {unknown} */ (window)
    );
  const later = own.__inventoryTimeout ?? setTimeout;
  const layers = () =>
    [
      ...document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
      ),
    ].filter((el) => el.getClientRects().length > 0).length;
  const asBefore = () =>
    unlike !== undefined &&
    performance.now() - begun < patience &&
    unlike ===
      JSON.stringify([
        (document.body.textContent ?? "").length,
        document.body.querySelectorAll("*").length,
        layers(),
        document.body.querySelectorAll('input:checked, [aria-expanded="true"], details[open]')
          .length,
        document.documentElement.scrollHeight,
        location.pathname + location.search,
      ]);
  const LOADING =
    '[data-slot="skeleton"], [role="status"][aria-busy="true"], [data-slot^="loading"], [data-slot="button"][data-pending]';
  /** One layer going while the next is on its way: a sheet with its words out and only its Close left. */
  const between = () =>
    [
      ...document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
      ),
    ]
      .filter((el) => el.getClientRects().length > 0)
      .some(
        (el) =>
          el.getAttribute("data-state") === "closed" ||
          (el.textContent ?? "").replace(/close/i, "").trim() === "",
      );
  /**
   * "Checking their day…": what the page says while it looks something up. A question it asks through
   * a server action never gets its answer here (the lock stopped it): that one is not waited for.
   */
  const lookingUp = () => {
    const noAnswer = (own.__inventoryNoAnswer ??= []);
    const stopped = own.__inventoryStopped?.includes("a server action") ?? false;
    const words = ["Checking", "Loading", "Looking up", "Reading", "Getting"];
    const found = document.evaluate(
      `//*[text()[${words.map((word) => `starts-with(normalize-space(.), "${word} ")`).join(" or ")}][contains(., "…")]]`,
      document.body,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    );
    let waits = false;
    for (let index = 0; index < found.snapshotLength; index += 1) {
      const el = /** @type {Element} */ (found.snapshotItem(index));
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      if (el.getClientRects().length === 0 || noAnswer.includes(text)) continue;
      if (stopped) noAnswer.push(text);
      else waits = true;
    }
    return waits;
  };
  const restless = () =>
    (own.__inventoryWork?.() ?? 0) > 0 ||
    between() ||
    lookingUp() ||
    !document.documentElement.hasAttribute("data-chrome") ||
    document.querySelector('[data-slot="page-header"]') === null ||
    [...document.querySelectorAll(LOADING)].some((el) => el.getClientRects().length > 0) ||
    document
      .getAnimations()
      .filter((animation) => animation.timeline === document.timeline)
      .some(
        (animation) =>
          animation.effect?.getComputedTiming().iterations !== Infinity &&
          animation.playState === "running",
      );
  return new Promise((resolve) => {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const end = (/** @type {boolean} */ answer) => {
      clearTimeout(timer);
      clearTimeout(limit);
      changes.disconnect();
      resolve(answer);
    };
    const look = () => {
      if (restless() || asBefore()) timer = later(look, 25);
      else end(true);
    };
    const again = () => {
      clearTimeout(timer);
      timer = later(look, calm);
    };
    const changes = new MutationObserver(again);
    changes.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "data-state",
        "hidden",
        "aria-expanded",
        "aria-hidden",
        "open",
        "class",
        "style",
      ],
    });
    const limit = later(() => end(false), most);
    again();
  });
}

/** How the page stands, as `comeToRest` compares it. */
export const standing = (/** @type {ReturnType<typeof pageMark>} */ mark) =>
  JSON.stringify([mark.size, mark.count, mark.layers, mark.on, mark.tall, mark.at]);

/** How the page stands, cheaply: to see that a press opened something, and that it undid itself. */
export function pageMark() {
  const LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
  const shown = (/** @type {Element} */ el) => el.getClientRects().length > 0;
  return {
    size: (document.body.textContent ?? "").length,
    count: document.body.querySelectorAll("*").length,
    layers: [...document.querySelectorAll(LAYERS)].filter(shown).length,
    // What only the style shows: a list folded out by a hidden checkbox changes no word of the page.
    on: document.body.querySelectorAll('input:checked, [aria-expanded="true"], details[open]')
      .length,
    tall: document.documentElement.scrollHeight,
    at: location.pathname + location.search,
  };
}
