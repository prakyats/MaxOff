import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * `data-hold-tap` is for view controls and layer openers only (ARCHITECTURE §14.2 l; the advisor
 * on #89, 2026-11-10, and on #191, 2026-12-02): the calendar's handle, day boxes, tabs, toggles,
 * and buttons that only open a dialog or sheet (Add note, Request leave). A write replayed up to
 * 2 s after the tap would surprise people and skip a confirm sheet not yet drawn. The head script
 * refuses a submit button or one in a form or commit footer (`NEVER_HELD`); this holds the source
 * to the same rule: no marked element is a submit button or a solid commit action (the colour
 * rule's `primary`, `danger`, `approve`, or the `destructive` prop; ADR-0015). Batch 5 M3 widened
 * it. A marked button says `type="button"`, and its name is unique on its screen (a replay finds
 * the tapped control by name: a shared one could open another row's sheet).
 *
 * **One commit is allowed (v7.1): Approve in the approval list**, which can be undone for 6 seconds and
 * whose name holds the item and its words (`approveHoldKey`), so a kept tap approves what was read or
 * nothing. Approve all, Reject, Stay, an early leave's Approve (no Undo) and every other write are not.
 */
const ROOT = join(process.cwd(), "src");

/**
 * A commit, in a marked element's opening tag: a submit; a solid variant (`primary`, `danger`,
 * `approve`: the colour rule's commits, `button-variants.ts`); a destructive submit (the `destructive`
 * prop); or a quiet button that commits (the `commits` prop).
 */
const COMMIT =
  /type=["{]?["']?submit|variant=["{]?["']?(primary|danger|approve)\b|\s(destructive|commits)(?=[\s=/>])/;

/** The one commit whose early tap is kept: a row's Approve in the approval list, by its own name. */
const isListApprove = ({ file, tag }: { file: string; tag: string }) =>
  file.endsWith(join("core", "ui", "composites", "approval-group.tsx")) &&
  /data-hold-tap=\{approveHoldKey\((id|group), row\)\}/.test(tag);

/** The mark, written out or spread through its constant (`{...{ [HOLD_TAP_ATTRIBUTE]: … }}`). */
const MARK = /data-hold-tap|HOLD_TAP_ATTRIBUTE/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : /\.tsx$/.test(name) ? [path] : [];
  });
}

/** Each JSX opening tag that carries the mark, from its `<` to the `>` that closes it. */
function markedTags(source: string): string[] {
  const tags: string[] = [];
  for (const match of source.matchAll(MARK)) {
    const at = match.index;
    // Inside a tag: the nearest `<` before it opens the element that carries the mark.
    // An attribute (`data-hold-tap=`) or a spread key (`[HOLD_TAP_ATTRIBUTE]`): never an import.
    const isMark =
      match[0] === "data-hold-tap" ? source[at + match[0].length] === "=" : source[at - 1] === "[";
    if (!isMark || source.lastIndexOf("<", at) < 0) continue;
    const start = source.lastIndexOf("<", at);
    let depth = 0;
    let end = at;
    for (; end < source.length; end++) {
      const ch = source[end];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      else if (ch === ">" && depth === 0) break;
    }
    tags.push(source.slice(start, end + 1));
  }
  return tags;
}

/**
 * The fixed names, each on a control drawn once on any screen (checked by hand, 2 Dec 2026):
 * a new fixed name fails `names each control once` until it is checked and added here.
 */
const DRAWN_ONCE = new Set([
  "calendar-handle", // the calendar's one handle
  "working-today", // the day strip's one action (My Day, Today)
  "hours", // the day strip's hours
  "late-add-reason", // the day strip's late reason
  "new-project", // a client's Projects tab
  "new-task", // the Tasks header (page-actions)
  "suggest-task", // one per screen: Tasks, requests, My Day, the calendar
  "add-expense", // Expenses: the empty state's or the list's, never both
  "request-leave", // the Leave header (page-actions)
  "more", // the phone's bar, drawn once by the shell
  "sign-out", // Me's last button (More's own is a row in a sheet, there only once the page works)
  // Menus whose code comes after the page: the stand-in's name, on the real button too (25 Dec 2026).
  "task-menu", // the task header's ⋯
  "project-menu", // the project header's ⋯
  "calendar-show", // the calendar's Show
  // The client page's one summary card (checked 24 Dec 2026: its skeleton draws no button).
  "summary-previous", // its pager, back
  "summary-next", // its pager, forward
  "summary-range", // its "Custom range"
  "summary-sent-back", // its Sent back row, when it opens the sheet
]);

/** Whether `at` sits inside a `.map(` call's parentheses in `source`. */
function insideMap(source: string, at: number): boolean {
  for (const match of source.matchAll(/\.map\(/g)) {
    const open = match.index + match[0].length - 1;
    if (open > at) break;
    let depth = 0;
    for (let index = open; index < source.length; index++) {
      if (source[index] === "(") depth++;
      else if (source[index] === ")" && --depth === 0) {
        if (at < index) return true;
        break;
      }
    }
  }
  return false;
}

describe("data-hold-tap marks view controls and layer openers only, and one Approve", () => {
  const uses = walk(ROOT).flatMap((file) =>
    markedTags(readFileSync(file, "utf8")).map((tag) => ({ file, tag })),
  );

  it("is in use (the guard would prove nothing otherwise)", () => {
    expect(uses.length).toBeGreaterThan(0);
  });

  it("is never on a submit button or a commit action, but for the approval list's Approve", () => {
    const commits = uses.filter(({ tag }) => COMMIT.test(tag));
    const offending = commits.filter((use) => !isListApprove(use));
    expect(offending.map(({ file, tag }) => `${file}: ${tag.slice(0, 80)}`)).toEqual([]);
    expect(commits.length - offending.length, "its two layouts, nothing else").toBe(2);
  });

  it('says type="button": a button with no type is a submit, which the head script never holds', () => {
    // main CI 46811816327 (2 Dec 2026): "Add note" was marked but had no type, so its tap before
    // hydration was let through and lost. The `Button` primitive sets no type of its own.
    const untyped = uses.filter(({ tag }) => !/\stype=["{]?["']?button["']?/.test(tag));
    expect(untyped.map(({ file, tag }) => `${file}: ${tag.slice(0, 80)}`)).toEqual([]);
  });

  it("names each control once: a fixed name only on a control drawn once per screen", () => {
    // A replay looks the tapped button up by its name when React swapped it, so two controls on
    // one screen must never share one (#191 review: Billing's dozen buttons, Stay until's rows).
    // A fixed name is allowed only here, each checked to be drawn once on any screen; a control
    // drawn per row, item or day builds its name from its own id.
    const literal = uses
      .map(({ file, tag }) => ({ file, key: /data-hold-tap="([^"]*)"/.exec(tag)?.[1] }))
      .filter((use): use is { file: string; key: string } => use.key !== undefined);
    const unvetted = literal.filter(({ key }) => !DRAWN_ONCE.has(key));
    expect(unvetted.map(({ file, key }) => `${file}: "${key}"`)).toEqual([]);
  });

  it("a menu's stand-in and its real button carry one name: the tap finds whichever stands there", () => {
    // 25 Dec 2026: the menu's code came within the 50 ms between two looks, under another name, and the
    // tap was dropped (8 of 80).
    const keys = (pattern: RegExp, tags: string[]) =>
      tags
        .flatMap((tag) =>
          [...tag.matchAll(pattern)].map((match) => match[1]!.replace("props.", "")),
        )
        .sort();
    const sources = walk(ROOT).map((file) => readFileSync(file, "utf8"));
    const standIns = keys(/menuStandIn\(\s*["`]([^"`]+)["`]/g, sources);
    const real = keys(
      /data-hold-tap=\{?["`]([^"`]+)["`]/g,
      uses.filter(({ tag }) => tag.startsWith("<DropdownMenuTrigger")).map(({ tag }) => tag),
    );
    expect(standIns.length).toBeGreaterThan(0);
    expect(real).toEqual(standIns);
  });

  it("the theme's buttons have a name each: Me shows two at once on a laptop", () => {
    const places = walk(ROOT)
      .flatMap((file) => [...readFileSync(file, "utf8").matchAll(/<ThemeToggle\b[^>]*>/g)])
      .map(([tag]) => /\bat="([^"]+)"/.exec(tag)?.[1] ?? "bar");
    expect(places.length).toBeGreaterThan(1);
    expect(new Set(places).size).toBe(places.length);
    const theme = (file: string) => readFileSync(join(ROOT, "core", "ui", "theme", file), "utf8");
    expect(theme("theme-toggle.tsx")).toContain("const name = `theme-menu:${at}`");
    expect(theme("theme-menu.tsx")).toMatch(/<DropdownMenuTrigger[^>]*data-hold-tap=\{name\}/);
  });

  it("never puts a fixed name on a control inside a .map() (one per row)", () => {
    const mapped = walk(ROOT).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return markedTags(source)
        .filter((tag) => /data-hold-tap="/.test(tag) && insideMap(source, source.indexOf(tag)))
        .map((tag) => `${file}: ${tag.slice(0, 80)}`);
    });
    expect(mapped).toEqual([]);
  });

  it("spots a fixed name inside a .map() (the guard's own check)", () => {
    const source =
      'rows.map((row) => (\n  <button type="button" data-hold-tap="open">{row.name}</button>\n))';
    expect(insideMap(source, source.indexOf("<button"))).toBe(true);
    expect(insideMap('<button type="button" data-hold-tap="open" />', 0)).toBe(false);
  });

  it("finds a mark on a commit action, written out or spread (the guard's own check)", () => {
    for (const source of [
      '<Button variant="primary" data-hold-tap="save">',
      '<Button variant="danger" data-hold-tap="delete">',
      '<Button variant="approve" data-hold-tap="approve">',
      '<Button destructive data-hold-tap="cancel">',
      '<Button variant="secondary" commits data-hold-tap="stay">',
      '<button type="submit" data-hold-tap="send">',
      '<Button {...{ [HOLD_TAP_ATTRIBUTE]: "save" }} variant="primary">',
    ]) {
      const [tag] = markedTags(source);
      expect(tag, source).toBeDefined();
      expect(COMMIT.test(tag!), source).toBe(true);
    }
  });

  it("leaves a view control alone, and an import of the mark is not a tag", () => {
    const source =
      'import { HOLD_TAP_ATTRIBUTE } from "x";\n<button type="button" data-hold-tap="day">';
    const tags = markedTags(source);
    expect(tags).toHaveLength(1);
    expect(COMMIT.test(tags[0]!)).toBe(false);
  });
});
