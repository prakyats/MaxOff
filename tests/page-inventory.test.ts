import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { guideFor, topicCount } from "@/modules/guide";

import { compare, likeness, table } from "../scripts/lib/page-inventory/compare.mjs";
import { openerCheck, provedOpeners, routesOf } from "../scripts/lib/page-inventory/openers.mjs";
import {
  inMotion,
  KEPT,
  NOT_LISTED,
  PAGES,
  pagesFor,
} from "../scripts/lib/page-inventory/routes.mjs";
import { SCENES } from "../scripts/lib/page-inventory/scenes.mjs";
import { approvedRemovals, fromText, toText } from "../scripts/lib/page-inventory/text.mjs";
import {
  type Inventory,
  type Item,
  readable,
  type Row,
} from "../scripts/lib/page-inventory/walk.mjs";
import { addressOf, factsOf, wordsReader } from "../scripts/lib/page-inventory/words.mjs";

const words = wordsReader([
  ["Ananya Rao", "{person}"],
  ["Local Admin", "{person}"],
  ["Lantern House", "{client}"],
  ["Cut the lamp teaser", "{task}"],
]);
const read = (text: string) => factsOf(words.read(text));

describe("words that hold for any data", () => {
  it.each([
    ["3 open tasks · 1 overdue", ["# open task", "# overdue"]],
    ["1 open task", ["# open task"]],
    [
      "Due Wed 23 Dec, 6 pm · Ananya Rao · Lantern House",
      ["Due <date>, <time>", "{person}", "{client}"],
    ],
    ["Meeting 8 – 9:30 pm · booked by Local A", ["Meeting <time>", "booked by {person}"]],
    ["until Thu 24", ["until <date>"]],
    // Over New Year both ends carry their year.
    ["Wed 30 Dec 2026 – Sat 2 Jan 2027", ["<date>"]],
    ["Fri, 8 Jan – Sat, 9 Jan 2027", ["<date>"]],
    ["No revenue Nov 2026–Jan 2027", ["No revenue <month>"]],
    ["none by now in Mar", ["none by now in <month>"]],
    ["May so far", ["<month> so far"]],
    ["May not be shared", ["May not be shared"]],
    ["2 days late", ["<length> late"]],
    ["16 h late", ["<length> late"]],
    ["December 2026 · ₹1,20,000 of ₹2 lakh", ["<month>", "₹# of ₹#"]],
    [
      "No revenue Jul–Nov · 1½ of 3, ½ left · none by now in Oct",
      ["No revenue <month>", "# of #, # left", "none by now in <month>"],
    ],
    ["₹ ••• of ₹ •••", ["₹ ••• of ₹ •••"]],
    ["Deliverables 9/12 done", ["Deliverables #/# done"]],
    ["Hello, Ananya", ["Hello, {person}"]],
  ])("%s", (text, facts) => {
    expect(read(text)).toEqual(facts);
  });

  it("reads a first name that is also a word only where a name stands", () => {
    expect(read("Local · Free all day")).toEqual(["{person}", "Free all day"]);
    expect(read("Local storage is off")).toEqual(["Local storage is off"]);
  });

  it("keeps the counts and the amounts apart, and no time or date among them", () => {
    expect(words.numbers("3 open tasks · ₹1,20,000 · 9/12 done · 2 h late · Wed 23 Dec")).toEqual([
      "₹1,20,000",
      "3",
      "9",
      "12",
    ]);
  });

  it("knows a person by one name, however the page writes it", () => {
    const team = wordsReader([
      ["Ravi Kumar", "{person}"],
      ["Ravi Nair", "{person}"],
      ["Ananya Rao", "{person}"],
      ["Cut the lamp teaser", "{task}"],
    ]);
    const names = (text: string) => team.about(text).map(([, name]) => name);
    expect(names("Ravi Kumar · booked by Ananya")).toEqual(["Ravi K", "Ananya"]);
    expect(names("Ravi K. · booked by Ananya Rao")).toEqual(["Ravi K", "Ananya"]);
    expect(team.read("Ravi K · 2 – 4 pm · booked by Ananya R")).toBe(
      "{person} · <time> · booked by {person}",
    );
    expect(team.about("Cut the lamp teaser")).toEqual([["{task}", "Cut the lamp teaser"]]);
    expect(names("Free all day")).toEqual([]);
    const short = wordsReader([
      ["Ira Kudva", "{person}"],
      ["Jeevan Lobo", "{person}"],
    ]);
    expect(short.read("You, Ira, Jeevan")).toBe("You, {person}");
  });

  it("puts ids, dates and numbers out of an address, and keeps its view", () => {
    const id = "3000000a-0000-4000-8000-000000000001";
    expect(addressOf(`/clients/${id}/projects/${id}?cycle=${id}`, "http://localhost:3201")).toBe(
      "/clients/:id/projects/:id?cycle=:id",
    );
    expect(addressOf("/calendar?view=day&date=2026-12-23", "http://localhost:3201")).toBe(
      "/calendar?date=:date&view=day",
    );
    expect(addressOf("/reports/close/2026-11", "http://localhost:3201")).toBe(
      "/reports/close/:month",
    );
  });
});

// ── The comparison ─────────────────────────────────────────────────────────────────────────────

type Told = {
  page: string;
  address?: string;
  opened?: string[];
  title?: string;
  items?: Partial<Item>[];
  rows?: Partial<Row>[];
  lines?: Record<string, number>;
  whose?: Record<string, string[][]>;
  record?: string;
};
const inventory = (places: Told[]): Inventory => ({
  role: "admin",
  width: 1280,
  places: places.map((place) => ({
    page: place.page,
    address: place.address ?? place.page,
    opened: place.opened ?? [],
    title: place.title ?? "",
    lines: place.lines ?? {},
    ...(place.whose ? { whose: place.whose } : {}),
    ...(place.record ? { record: place.record } : {}),
    items: (place.items ?? []).map((item) => ({
      kind: "text",
      name: "",
      part: "",
      slot: "",
      ...item,
    })),
    rows: (place.rows ?? []).map((row) => ({ part: "", to: "", slot: "", says: [], ...row })),
  })),
  notOpened: [],
  stopped: [],
  warnings: [],
  presses: 0,
  reloads: [],
});
const said = (live: Told[], fresh: Told[]) =>
  compare(inventory(live), inventory(fresh)).findings.map(({ status, what, now, taps }) => ({
    status,
    what,
    now,
    taps,
  }));

describe("what became of each thing", () => {
  const nav = { page: "every page", items: [{ kind: "link", name: "Clients", to: "/clients" }] };

  it("finds nothing when both say the same", () => {
    const places = [
      nav,
      {
        page: "/today",
        items: [{ kind: "button", name: "New task" }, { name: "Nothing needs you" }],
      },
    ];
    expect(said(places, places)).toEqual([]);
  });

  it("calls a button that is nowhere gone", () => {
    expect(
      said([{ page: "/today", items: [{ kind: "button", name: "Export" }] }], [{ page: "/today" }]),
    ).toEqual([{ status: "gone", what: "Export", now: "", taps: null }]);
  });

  it("calls it moved when the role can still reach it, with the page and the taps", () => {
    const send = { kind: "button", name: "Export", slot: "export-list" };
    const live = [nav, { page: "/today", items: [send] }];
    const fresh = [
      nav,
      { page: "/today" },
      { page: "/clients", items: [{ kind: "button", name: "More" }] },
      { page: "/clients", opened: ["More"], items: [{ ...send, kind: "item" }] },
    ];
    expect(said(live, fresh)).toEqual([
      { status: "moved", what: "Export", now: "/clients, in “More”", taps: 2 },
    ]);
  });

  it("says when the other place had it before too, and trusts a sentence only where it is new", () => {
    const link = { kind: "link", name: "Approvals", to: "/approvals" };
    const menu = { page: "every page", items: [link] };
    expect(said([menu, { page: "/today", items: [link] }], [menu, { page: "/today" }])).toEqual([
      {
        status: "moved",
        what: "Approvals → /approvals",
        now: "the frame round every page, as before",
        taps: 0,
      },
    ]);
    const sentence = { name: "Waiting for the Owner" };
    const other = { page: "/leave", items: [sentence] };
    const [stood] = said(
      [{ page: "/tasks", items: [sentence] }, other],
      [{ page: "/tasks" }, other],
    );
    expect(stood).toMatchObject({ status: "gone" });
    const [went] = said([{ page: "/tasks", items: [sentence] }], [{ page: "/tasks" }, other]);
    expect(went).toMatchObject({ status: "moved", now: "/leave" });
  });

  it("tells what left one page from what only stands somewhere else now", () => {
    const link = { kind: "link", name: "Approvals", to: "/approvals" };
    const on = (page: string, items = [link]) => ({ page, items });
    const left = (live: Told[], fresh: Told[]) =>
      compare(inventory(live), inventory(fresh)).findings.map((finding) => finding.left ?? false);
    // The other page had it all along: the permanent test counts it as gone from this one.
    expect(
      left([nav, on("/today"), on("/people")], [nav, on("/today", []), on("/people")]),
    ).toEqual([true]);
    expect(left([nav, on("/today")], [nav, on("/today", []), on("/clients")])).toEqual([false]);
  });

  it("tells what is new on a page although another page says the same", () => {
    const stay = { kind: "button", name: "Stay until…" };
    const live = [
      { page: "/today", items: [stay] },
      { page: "/people", items: [{ name: "The team" }] },
    ];
    const fresh = [
      { page: "/today", items: [stay] },
      { page: "/people", items: [{ name: "The team" }, stay, { name: "Since June" }] },
    ];
    const { added, here } = compare(inventory(live), inventory(fresh));
    expect(added.map(({ what }) => what)).toEqual(["Since June"]);
    expect(here).toEqual([{ page: "/people", place: "", what: "Stay until…" }]);
  });

  it("says when words became a picture that only a screen reader still names", () => {
    const name = { name: "Leave requested", part: "Team today" };
    expect(
      said(
        [{ page: "/today", items: [name] }],
        [{ page: "/today", items: [{ ...name, heard: true }] }],
      ),
    ).toEqual([
      {
        status: "heard",
        what: "Leave requested",
        now: "a picture, or nothing to see: only a screen reader still says it",
        taps: 0,
      },
    ]);
  });

  it("finds a name on a line that became the person's photo", () => {
    const line = { part: "Attention", to: "/tasks/:id" };
    const items = [{ name: "<length> late", part: "Attention", row: true as const }];
    const live = {
      page: "/today",
      items,
      rows: [{ ...line, says: ["<length> late", "{person}", "{task}"], hears: ["{person}"] }],
    };
    const calm = {
      page: "/today",
      items,
      rows: [{ ...line, says: ["<length> late", "{task}"], hears: ["{person}"] }],
    };
    expect(said([live], [live])).toEqual([]);
    expect(said([live], [calm]).map(({ status, what }) => [status, what])).toEqual([
      ["heard", "{person}"],
    ]);
  });

  it("does not take one word on another page for the same thing: gone, and where to look", () => {
    const edit = { kind: "button", name: "Edit" };
    expect(
      said(
        [nav, { page: "/today", items: [{ ...edit, slot: "day-edit" }] }],
        [nav, { page: "/today" }, { page: "/clients", items: [{ ...edit, slot: "client-edit" }] }],
      ),
    ).toEqual([
      {
        status: "gone",
        what: "Edit",
        now: "gone from here; the same words stand in /clients, perhaps for something else",
        taps: null,
      },
    ]);
  });

  it("never says moved to the same page with another record: there is no way there", () => {
    const reopen = { kind: "button", name: "Reopen this task", slot: "task-reopen" };
    const task = (page: string, items: Partial<Item>[]) => ({ page, address: "/tasks/:id", items });
    expect(
      said(
        [task("/tasks/:late", [reopen]), task("/tasks/:done", [reopen])],
        [task("/tasks/:late", []), task("/tasks/:done", [reopen])],
      ),
    ).toEqual([{ status: "gone", what: "Reopen this task", now: "", taps: null }]);
  });

  it("finds one of two that say the same words in two parts of a page", () => {
    const overdue = (part: string, of: string) => ({
      name: "# overdue",
      part,
      of,
      row: true as const,
    });
    const live = [
      {
        page: "/today",
        items: [overdue("My clients", "/clients/:id"), overdue("Tasks I gave", "/tasks/:id")],
      },
    ];
    expect(
      said(live, [{ page: "/today", items: [overdue("Tasks I gave", "/tasks/:id")] }]),
    ).toEqual([
      {
        status: "gone",
        what: "# overdue",
        now: "gone from here; the same words under “Tasks I gave” were there before too",
        taps: null,
      },
    ]);
  });

  it("knows a part under a new name by what stands in it", () => {
    const part = (name: string) => ({
      page: "/today",
      items: [
        { name: "# open task", part: name },
        { name: "Nothing late", part: name },
        { kind: "button", name: "Remind", part: name },
      ],
    });
    expect(said([part("Everyone today")], [part("Team")])).toEqual([]);
  });

  it("says when a part shows fewer rows, and when a count is another one", () => {
    const today = (rows: number, count: string) => ({
      page: "/today",
      items: [{ name: "# late", part: "Tasks", numbers: [count] }],
      lines: { Tasks: rows },
    });
    expect(said([today(5, "3")], [today(3, "2")])).toEqual([
      { status: "number", what: "# late", now: "3 → 2", taps: 0 },
      { status: "fewer", what: "5 rows", now: "3 rows", taps: 0 },
    ]);
  });

  describe("the line of one record", () => {
    const each = (names: string[]) => names.map((name) => name.split(" by "));
    const today = (needs: string[], week: string[], more: string[] = []) => [
      { page: "/today", whose: { "Needs you": each(needs), "This week": each(week) } },
      ...(more.length > 0
        ? [{ page: "/today", opened: ["Show all #"], whose: { "This week": each(more) } }]
        : []),
    ];
    const lines = (live: Told[], fresh: Told[]) =>
      said(live, fresh).map(({ what, now, taps }) => [what, now, taps]);

    it("is told by name when it went from its list, and where the record still has one", () => {
      expect(lines(today(["Reel"], ["Reel", "Shoot"]), today(["Reel"], ["Shoot"]))).toEqual([
        ["Reel", "this page, under “Needs you”, as before", 0],
      ]);
      expect(lines(today(["Shoot"], ["Reel"]), today(["Shoot"], []))).toEqual([["Reel", "", null]]);
    });

    it("counts a record's lines, and says when it has one fewer", () => {
      expect(lines(today(["Asha", "Asha"], []), today(["Asha"], []))).toEqual([
        ["Asha", "one line fewer about it here", 0],
      ]);
    });

    it("still counts on a line it shares now, but not where it only booked somebody", () => {
      expect(lines(today([], ["Asha", "Ravi"]), today([], ["Asha by Ravi"]))).toEqual([]);
      const booked = ["Ravi by Asha", "Joel by Asha"];
      expect(lines(today([], ["Asha", ...booked]), today([], booked))).toEqual([
        ["Asha", "this page, under “This week”, as before", 0],
      ]);
    });

    it("is one tap further when the list folds before it, and no matter when it came nearer", () => {
      const open = today([], ["Reel", "Shoot"]);
      const folded = today([], ["Reel"], ["Shoot"]).map((place) => ({
        ...place,
        items: [{ kind: "button", name: "Show all #", part: "This week" }],
      }));
      expect(
        compare(inventory(open), inventory(folded)).findings.map(({ what, now, taps }) => [
          what,
          now,
          taps,
        ]),
      ).toEqual([["Shoot", "this page, in “Show all #”, under “This week”", 1]]);
      expect(lines(folded, open).filter(([what]) => what === "Shoot")).toEqual([]);
    });
  });

  it("calls it reworded when it goes to the same place in other words", () => {
    const link = (name: string) => ({
      page: "/today",
      items: [{ kind: "link", name, to: "/calendar?view=week" }],
    });
    expect(said([link("See the week")], [link("The week")])).toEqual([
      {
        status: "reworded",
        what: "See the week → /calendar?view=week",
        now: "“The week”",
        taps: 0,
      },
    ]);
  });

  it("does not pass a figure off as reworded: the address is there, the figure is gone", () => {
    const [finding] = said(
      [{ page: "/today", items: [{ kind: "link", name: "# await your OK", to: "/approvals" }] }],
      [{ page: "/today", items: [{ kind: "link", name: "Approvals", to: "/approvals" }] }],
    );
    expect(finding?.status).toBe("gone");
  });

  // The owner's case, 23 Dec 2026: "My clients" on the Admin's Today went from "3 open tasks ·
  // 1 overdue" to one of the two, and another client's row still said the other.
  it("finds a row that lost one of its two numbers, though another row still says it", () => {
    const facts = (names: string[]) => names.map((name) => ({ name, of: "/clients/:id" }));
    const live = [
      nav,
      {
        page: "/today",
        items: facts(["# open task", "# overdue"]),
        rows: [
          { to: "/clients/:id", says: ["# open task", "# overdue", "{client}"] },
          { to: "/clients/:id", says: ["# open task", "{client}"] },
        ],
      },
    ];
    const calm = {
      page: "/today",
      items: facts(["# open task", "# overdue"]),
      rows: [
        { to: "/clients/:id", says: ["# overdue", "{client}"] },
        { to: "/clients/:id", says: ["# open task", "{client}"] },
      ],
    };
    expect(said(live, [nav, calm])).toEqual([
      { status: "gone", what: "# open task", now: "", taps: null },
    ]);
    // With the client's own page saying it, it moved there: Today → the client is one tap.
    const own = { page: "/clients/:id", items: [{ name: "# open task" }] };
    const link = { kind: "link", name: "{client}", to: "/clients/:id" };
    expect(said(live, [nav, { ...calm, items: [...calm.items, link] }, own])).toEqual([
      { status: "moved", what: "# open task", now: "/clients/:id", taps: 1 },
    ]);
  });

  it("finds a word that went from one record's line, though other lines still say it", () => {
    const rows = (urgent: string[]) =>
      ["Cut the teaser", "Mix the sound", "Trim the intro"].map((about) => ({
        part: "Open tasks",
        to: "/tasks/:id",
        about,
        says: ["{task}", "Due <date>", ...(urgent.includes(about) ? ["Urgent"] : [])],
      }));
    const tasks = (urgent: string[], own: string[] = []) => [
      {
        page: "/tasks",
        items: [
          { name: "Urgent", part: "Open tasks", row: true as const },
          { name: "Due <date>", part: "Open tasks", row: true as const },
        ],
        rows: rows(urgent),
      },
      ...own.map((record, index) => ({
        page: `/tasks/:task${index}`,
        address: "/tasks/:id",
        record,
        items: [{ name: "Urgent" }],
      })),
    ];
    const all = ["Cut the teaser", "Mix the sound", "Trim the intro"];
    const lost = compare(inventory(tasks(all)), inventory(tasks(["Cut the teaser"]))).findings;
    expect(lost).toMatchObject([
      { status: "gone", what: "Urgent", lines: ["Mix the sound", "Trim the intro"] },
    ]);
    // One tap in, when the record's own page says it; another record's page does not count.
    const own = tasks(["Cut the teaser", "Mix the sound"], ["Trim the intro"]);
    expect(compare(inventory(tasks(all)), inventory(own)).findings).toMatchObject([
      { status: "moved", what: "Urgent", now: "/tasks/:task0", lines: ["Trim the intro"] },
    ]);
    const other = tasks(["Cut the teaser", "Mix the sound"], ["Mix the sound", "Trim the intro"]);
    other[2]!.items = [];
    expect(compare(inventory(tasks(all)), inventory(other)).findings).toMatchObject([
      { status: "gone", what: "Urgent", lines: ["Trim the intro"] },
    ]);
  });

  it("never takes another list's line about the same record for the one that went", () => {
    // A person's day in the week's strip; the same person's booking of today stays.
    const strip = { part: "Week", slot: "calendar-day", says: ["#", "[#]"] };
    const crew = {
      part: "Crew",
      slot: "calendar-booking",
      about: "Devan",
      says: ["<time>", "{person}"],
    };
    const calendar = (whose: string[]) =>
      inventory([
        {
          page: "/calendar",
          items: [
            { name: "#", part: "Week", row: true },
            { name: "{person}", part: "Crew", row: true },
          ],
          rows: [...whose.map((about) => ({ ...strip, about })), crew],
          whose: { Week: whose.map((name) => [name]), Crew: [["Devan"]] },
        },
        {
          page: "/reports/month",
          rows: [{ part: "", about: "Devan", says: ["#", "{person}"] }],
        },
      ]);
    expect(compare(calendar(["Devan", "Tara"]), calendar(["Tara"])).findings).toMatchObject([
      { status: "line", what: "Devan" },
    ]);
  });

  it("knows a sheet by its title when the button that opens it changed", () => {
    const sheet = (name: string) => ({
      page: "/today",
      opened: [name],
      title: "Set dates",
      items: [{ kind: "button", name: "Pick a date" }],
    });
    expect(
      said([{ page: "/today" }, sheet("{client}")], [{ page: "/today" }, sheet("Set dates")]),
    ).toEqual([]);
  });

  it("knows a list folded out on the page by its button, not by the page's title", () => {
    const today = (button: string) => [
      { page: "/today", title: "Today" },
      { page: "/today", title: "Today", opened: ["See all #"], items: [{ name: "Emails" }] },
      { page: "/today", title: "Today", opened: [button], items: [{ name: "Free all day" }] },
    ];
    expect(said(today("Show all #"), today("Show all # · # on leave"))).toEqual([]);
  });

  it("says not seen, never gone, when the button is still there and what it opens was not read", () => {
    const page = { page: "/today", items: [{ kind: "button", name: "Edit hours" }] };
    const sheet = {
      page: "/today",
      opened: ["Edit hours"],
      title: "Hours",
      items: [{ kind: "field", name: "Work starts" }],
    };
    expect(said([page, sheet], [page])).toEqual([
      { status: "unseen", what: "Work starts", now: "", taps: null },
    ]);
    // The button is gone too: then so is the field.
    expect(said([page, sheet], [{ page: "/today" }]).map(({ status }) => status)).toEqual([
      "gone",
      "gone",
    ]);
  });

  it("writes one line for the same finding at both widths", () => {
    const comparison = compare(
      inventory([{ page: "/today", items: [{ kind: "button", name: "Export" }] }]),
      inventory([{ page: "/today" }]),
    );
    const text = table(
      [
        { role: "admin", width: 1280, comparison },
        { role: "admin", width: 375, comparison },
        { role: "staff", width: 375, comparison },
      ],
      { live: "v1", fresh: "v2" },
    );
    expect(text).toContain("**Gone 1 · moved 0 · reworded 0**");
    expect(text).toContain(
      "| Admin, Crew (phone) | /today |  | button “Export” | nowhere for this role |  |",
    );
  });

  it("weighs how alike two texts are by their words", () => {
    expect(likeness("Started late", "Late")).toBeCloseTo(2 / 3);
    expect(likeness("See the week", "Calendar")).toBe(0);
  });
});

describe("a row's facts stand together", () => {
  it("keeps each row whole and drops the data", () => {
    const thing = { at: ["My clients · 4"], row: 1, slot: "today-client-row" };
    const { rows, items } = readable(
      [
        {
          ...thing,
          kind: "link",
          name: "Lantern House",
          to: "/clients/3000000a-0000-4000-8000-000000000001",
        },
        { ...thing, kind: "text", name: "4 open tasks · 1 overdue" },
      ],
      { words, base: "http://localhost:3201" },
    );
    expect(rows).toEqual([
      {
        part: "My clients",
        to: "/clients/:id",
        slot: "today-client-row",
        says: ["# open task", "# overdue", "{client}"],
        about: "Lantern House",
      },
    ]);
    expect(items.map((item) => item.name)).toEqual(["{client}", "# open task", "# overdue"]);
  });

  it("remembers what each row is about: a task before the people on it", () => {
    const at = ["Needs you"];
    const { whose } = readable(
      [
        { at, row: 1, slot: "", kind: "text", name: "Ananya Rao" },
        { at, row: 1, slot: "", kind: "link", name: "Cut the lamp teaser", to: "/tasks/1" },
        { at, row: 2, slot: "", kind: "text", name: "Ananya · on leave" },
        { at, row: 3, slot: "", kind: "text", name: "Nothing else" },
      ],
      { words, base: "http://localhost:3201" },
    );
    expect(whose).toEqual({ "Needs you": [["Cut the lamp teaser", "Ananya"], ["Ananya"]] });
  });
});

// ── What may be pressed ────────────────────────────────────────────────────────────────────────

describe("buttons proved to only change the screen", () => {
  const root = mkdtempSync(join(tmpdir(), "openers-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const file = (path: string, text: string) => {
    mkdirSync(dirname(join(root, "src", path)), { recursive: true });
    writeFileSync(join(root, "src", path), text);
  };
  file("actions.ts", `"use server";\nexport async function approve(id: string) { return id; }\n`);
  file(
    "save.ts",
    `export function save() { return fetch("/api/x", { method: "POST" }); }\nexport function look() { return fetch("/api/x"); }\n`,
  );
  file(
    "ui.tsx",
    `export function Row({ onOpen }: { onOpen: () => void }) { return <button data-slot="row-open" onClick={onOpen}>Look</button>; }\n` +
      `export function Told({ slot, onOpen, children }) { return <button data-slot={slot} onClick={onOpen}>{children}</button>; }\n` +
      `export function Twice({ slot, onOpen, day }) { return <Told slot={slot} onOpen={onOpen}>{day}</Told>; }\n` +
      `export function Line({ slot, onOpen, title }) { return <li data-slot={slot}><span><button onClick={onOpen}>{title}</button></span></li>; }\n` +
      `export function Risky({ slot, onOpen, name }) { return <button data-slot={slot} onClick={onOpen}>{name}</button>; }\n`,
  );
  file(
    "screen.tsx",
    `import { useState } from "react";
import { approve } from "./actions";
import { look, save } from "./save";
import { Line, Risky, Row, Told, Twice } from "./ui";
const Later = tapPart(() => import("./later"));
export function Screen({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const show = () => { look(); setOpen(true); };
  return (<div>
    <button onClick={() => setOpen(true)}>Edit details</button>
    <button onClick={show}>Review</button>
    <button onClick={() => { setOpen(true); Later.ahead(); }}>New project</button>
    <button onClick={() => { setOpen(false); approve(id); }}>Approve</button>
    <button onClick={() => save()}>Keep it</button>
    <button onClick={() => { setOpen(true); }} type="submit">Send in</button>
    <button data-slot="mark-done" onClick={() => approve(id)}>Mark done</button>
    <li data-slot="line"><button onClick={() => setOpen(!open)}>{id}</button></li>
    <Row onOpen={() => setOpen(true)} />
    <Told slot="claim" onOpen={() => setOpen(true)}>{id}</Told>
    <Twice slot="own-day" onOpen={() => setOpen(true)} day={id} />
    <Line slot="item-row" onOpen={() => setOpen(true)} title={id} />
    <Line slot="send-row" onOpen={() => approve(id)} title={id} />
    <Risky slot="opens" onOpen={() => setOpen(true)} name={id} />
    <Risky slot="approves" onOpen={() => approve(id)} name={id} />
  </div>);
}
`,
  );
  file("app/(main)/today/page.tsx", "export default function Page() { return null; }\n");
  const can = openerCheck(provedOpeners(root));
  const named = (name: string, own?: string, slot = own ?? "") => can({ own, slot, name });

  it("presses what only sets the screen's state, through a function, a prop or a read", () => {
    expect(named("Edit details")).toBe(true);
    expect(named("Review")).toBe(true);
    expect(named("New project")).toBe(true);
    expect(named("Look", "row-open")).toBe(true);
    expect(named("Lamp reel two", undefined, "line")).toBe(true);
  });

  it("follows a row's slot through the components it is handed to", () => {
    expect(named("Parking at the mall", "claim")).toBe(true);
    expect(named("Fri 25 Dec", "own-day")).toBe(true);
    // The same row, told to save elsewhere: only that one is left alone.
    expect(named("Parking at the mall", "opens")).toBe(true);
    expect(named("Parking at the mall", "approves")).toBe(false);
    expect(named("Lamp reel two", undefined, "item-row")).toBe(true);
    expect(named("Lamp reel two", undefined, "send-row")).toBe(false);
  });

  it("never presses a server action, a request that writes, a submit or what it does not know", () => {
    expect(named("Approve")).toBe(false);
    expect(named("Keep it")).toBe(false);
    expect(named("Send in")).toBe(false);
    expect(named("Mark done", "mark-done")).toBe(false);
    expect(named("Something new")).toBe(false);
  });

  it("lists a checkout's pages without their groups", () => {
    expect(routesOf(root)).toEqual(["/today"]);
  });
});

describe("the saved inventory", () => {
  it("keeps the version's line and not the build's own name", () => {
    const line = (name: string) =>
      readable([{ kind: "text", name, at: [], row: 0, slot: "app-version" }], {
        words,
        base: "http://localhost:3201",
      }).items.map((item) => item.name);
    expect(line("Version local")).toEqual(["Version <build>"]);
    expect(line("Version 277/merge · 36b4b95")).toEqual(["Version <build>"]);
    expect(line("Version v4.27.0")).toEqual(["Version <build>"]);
  });

  it("reads back all it wrote", () => {
    const saved = inventory([
      {
        page: "/today",
        items: [
          { kind: "heading", name: "Today" },
          { kind: "link", name: "Open “Asha’s” list → all", to: "/tasks?x=:id", part: "Needs you" },
          { name: "# overdue", part: "My clients", slot: "row", of: "/clients/:id", row: true },
          { name: "On leave", part: "My clients", slot: "row", row: true, heard: true },
        ],
        rows: [
          {
            part: "My clients",
            to: "/clients/:id",
            slot: "row",
            says: ["# overdue", "{client}"],
            about: "Lantern House",
          },
          { part: "", to: "", slot: "", says: ["a + b", "c"], hears: ["{person}", "On leave"] },
        ],
        whose: { "My clients": [["Lantern House"]] },
      },
      {
        page: "/tasks/:done",
        address: "/tasks/:id",
        opened: ["Task actions", "Edit “it” › now"],
        title: "Edit task",
        record: "Cut the lamp teaser",
        items: [{ kind: "field", name: "", slot: "task-title" }],
      },
    ]);
    const read = fromText(toText(saved, "note"));
    expect(read.role).toBe("admin");
    expect(read.width).toBe(1280);
    // A page that isn't read again keeps its place in the file.
    expect(toText({ ...saved, places: [...saved.places].reverse() }, "note")).toBe(
      toText(saved, "note"),
    );
    const inOrder = [...saved.places].sort((a, b) =>
      JSON.stringify([a.page, a.opened]) < JSON.stringify([b.page, b.opened]) ? -1 : 1,
    );
    const sorted = (places: Inventory["places"]) =>
      places.map((place) => ({
        ...place,
        items: [...place.items].sort((a, b) => a.name.localeCompare(b.name)),
        rows: [...place.rows].sort((a, b) => a.part.localeCompare(b.part)),
      }));
    expect(sorted(read.places)).toEqual(sorted(inOrder));
    expect(compare({ ...saved, ...read }, saved).findings).toEqual([]);
  });

  it("takes only removals with a date and the owner's words", () => {
    const list =
      "# Removed with approval\n2026-12-22 | owner | /today | Hello, {person} | “gone”\n";
    expect(approvedRemovals(list)).toEqual([
      {
        date: "2026-12-22",
        who: "owner",
        page: "/today",
        what: "Hello, {person}",
        words: "“gone”",
      },
    ]);
    expect(() => approvedRemovals("2026-12-22 | owner | /today | Hello")).toThrow(/line 1/);
  });
});

describe("the list of pages", () => {
  it("has every page of the app", () => {
    const listed = new Set(PAGES.map(([path]) => path.replace(/\?.*/, "").replace(/:\w+/g, "[]")));
    const missing = routesOf(process.cwd()).filter(
      (route) => !NOT_LISTED.test(route) && !listed.has(route.replace(/\[\w+\]/g, "[]")),
    );
    expect(missing).toEqual([]);
  });

  it("has every topic of Help folded out in the lists", () => {
    // Twice some were left closed and nothing said so (25 Dec 2026). Each topic says once what it is for.
    for (const [role, who] of [
      ["owner", "owner"],
      ["admin", "admin"],
      ["staff", "crew"],
    ] as const)
      for (const width of [1280, 375]) {
        const list = readFileSync(`e2e/inventory/${who}-${width}.txt`, "utf8");
        expect(list.match(/^ {2}text “What it's for: /gm), `${who} ${width}`).toHaveLength(
          topicCount(guideFor(role).sections),
        );
      }
  });

  it("keeps every address for every role that opens it", () => {
    const patterns = (pages: typeof PAGES) =>
      new Set(
        pages.flatMap(([page, roles]) =>
          roles.map((role) => `${role} ${page.replace(/\?.*/, "").replace(/:\w+/g, "[]")}`),
        ),
      );
    expect([...patterns(PAGES)].filter((each) => !patterns(KEPT).has(each))).toEqual([]);
  });

  it("does not judge a page while its words follow the month's turn or the night", () => {
    const judged = (day: string, hour: number) =>
      KEPT.map(([page]) => page).filter((page) => !inMotion(day, hour)(page));
    expect(judged("2026-12-24", 11)).toHaveLength(KEPT.length);
    // A project's page asks about the next month from seven days before it.
    expect(judged("2026-12-25", 11)).toHaveLength(KEPT.length - 2);
    expect(judged("2026-12-25", 11)).not.toContain("/clients/:client/projects/:project");
    expect(judged("2026-11-23", 11)).toHaveLength(KEPT.length);
    expect(judged("2026-11-24", 11)).toHaveLength(KEPT.length - 2);
    expect(judged("2027-01-06", 20)).toHaveLength(KEPT.length);
    expect(judged("2026-12-27", 11)).not.toContain("/clients/:client");
    expect(judged("2027-01-05", 11)).not.toContain("/reports/close/:lastMonth");
    expect(judged("2027-02-24", 11)).not.toContain("/reports/revenue");
    expect(judged("2026-12-24", 21)).not.toContain("/my-day");
    expect(judged("2026-12-24", 5)).not.toContain("/reports/month?month=:lastMonth");
    // Each name on those lists is a page the test opens, and most pages are judged at any time.
    const open = new Set(KEPT.map(([page]) => page));
    expect(open.size - judged("2026-12-31", 23).length).toBe(23);
    expect(judged("2026-12-31", 23).length).toBeGreaterThan(30);
  });

  it("reads each scene on pages of its roles, and none with a record before a row is made", () => {
    const ids = { lastMonth: "2026-11", yesterday: "2026-12-22" };
    for (const [name, scene] of Object.entries(SCENES)) {
      for (const role of scene.roles) {
        const pages = pagesFor(
          role as "owner",
          ids,
          PAGES.filter(([page]) => scene.pages.test(page)),
        );
        expect(pages.length, `${name}, ${role}`).toBeGreaterThan(0);
      }
    }
  });
});
