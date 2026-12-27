import { nameShortener } from "@/core/lib/short-name";
import { toISTDate } from "@/core/time";

import { entryTitle } from "./alerts";
import type { AlertActor, AlertLine, AlertsCursor } from "./calm-lines";
import { twelveHourTimes } from "./when";

/**
 * How an alert reads in the Owner's and an Admin's list (owner 23 Dec 2026): MaxOff's own words, with first
 * names, without the sentence that says the title again, and with what a line of several says instead. What
 * was sent is never changed; this is only how the list says it.
 *
 * **Nobody's typed words are touched.** A name is made short only where MaxOff wrote it (at a sentence's
 * start, after "Approved by "…), never inside a comment, a reason, or a task's, project's or client's name.
 * Words that don't fit the shape below stay as they were stored: an old alert, a renamed person, a kind
 * without words of its own.
 */

/** An entry of the caller's alerts, as the read gives it (`InboxRow`). */
interface StoredAlert {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  createdAt: string;
  runSize: number;
  runKinds: readonly string[];
  runUnread: readonly string[];
  actor: AlertActor;
  waiting: boolean;
  record: string | null;
  more: boolean;
  oneActor: boolean;
}

/** What the list says: a title, the one more thing worth reading, and how it reads among others. */
interface Words {
  title: string;
  detail: string | null;
  among?: Omit<NonNullable<AlertLine["among"]>, "key" | "record">;
}

/** An alert's stored words, with the names MaxOff wrote in them within reach. */
interface Told {
  title: string;
  body: string | null;
  /** The person who caused it, by their short name; null when nobody did, or nobody the reader can see. */
  who: string | null;
  /** The reader still has to decide it. */
  waiting: boolean;
  /** How many alerts it stands for, when all are of its kind and by one person; null when others are among them. */
  alike: number | null;
  /** The text reads `before`, a person's name, `after`, and then the rest: their short name and the rest. */
  read(text: string | null, before: string, after: string): { who: string; rest: string } | null;
  /**
   * The text with the first name standing right after `marker` made short ("" = where the text starts). With
   * `then`, only a name those words follow (`END`: that the text ends with), so a project or a client that has
   * a colleague's name in it is not taken for them.
   */
  shorten(text: string, marker: string, then?: string): string;
}

/** What follows `label` in a text that starts with it. */
function past(text: string, label: string): string | null {
  return text.startsWith(label) ? text.slice(label.length) : null;
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const joined = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" · ") || null;
/** What follows "Kiran marked it Done", under a line that already says so: " (late) · v2" → "late · v2". */
const tag = (rest: string) => joined(...rest.replace(" (late)", " · late").split(" · "));
/** A task's name in a line of several: that it came in late is said there too. */
const listed = (task: string, rest: string) =>
  rest.startsWith(" (late)") ? `${task} (late)` : task;

/** A claim as its alert names it, to its first date, and what follows. */
const CLAIM = /^((?:.+? · )??\d{1,2} [A-Z][a-z]{2})(?: · (.+))?$/;

/** What was asked for, before its day in a line of several; ordinary leave says only its day. */
const LEAVE_KINDS: Record<string, string> = {
  "requested comp leave": "comp leave",
  "requested a half day": "half day",
  "requested a full day: ½ comp + ½ leave": "½ comp + ½ leave",
};

/** "Asha put Monthly reels on hold": one person did one thing to one record. */
const DID: Record<string, { before: string; after?: string; line: string }> = {
  client_created: { before: " added the client ", line: "added {n} clients" },
  project_held: { before: " put ", after: " on hold", line: "put {n} projects on hold" },
  project_resumed: { before: " resumed ", line: "resumed {n} projects" },
  project_cancelled: { before: " cancelled ", line: "cancelled {n} projects" },
  project_completed: { before: " completed ", line: "completed {n} projects" },
  project_reopened: { before: " reopened ", line: "reopened {n} projects" },
  item_cancelled: { before: " cancelled ", line: "cancelled {n} deliverables" },
  item_reopened: { before: " reopened ", line: "reopened {n} deliverables" },
  task_held: { before: " put ", after: " on hold", line: "put {n} tasks on hold" },
  task_resumed: { before: " resumed ", line: "resumed {n} tasks" },
  task_asked_about: { before: " is asking about ", line: "is asking about {n} tasks" },
};

/** "Cancelled: Monthly reels": what happened, then the record; the person is the alert's own. */
const LABELLED: Record<string, { label: string; line: string }> = {
  item_rejected: { label: "Sent back: ", line: "sent back {n} deliverables" },
  task_cancelled: { label: "Cancelled: ", line: "cancelled {n} tasks" },
  task_changed: { label: "Task changed: ", line: "changed {n} tasks" },
  task_changes_requested: { label: "Changes requested: ", line: "asked for changes on {n} tasks" },
  task_reopened: { label: "Reopened: ", line: "reopened {n} tasks" },
  task_request_converted: { label: "Suggestion accepted: ", line: "accepted {n} suggestions" },
  task_request_declined: { label: "Suggestion declined: ", line: "declined {n} suggestions" },
};

/** Where else MaxOff wrote a person's name: right after these words ("" = the text starts with it). */
type Place = readonly [marker: string, then?: string];
const END = "";
const NAMED: Record<string, { title?: Place; body?: Place }> = {
  early_leave_requested: { title: [""] },
  approvals_moved: { title: [" moved to you: "] },
  client_admin_assigned: { body: [" to you by "] },
  client_admin_removed: { body: [""] },
  coordinator_assigned: { title: ["You now coordinate "], body: [""] },
  coordinator_missing: { title: [""], body: [""] },
  coordinator_removed: { title: [""] },
  cycle_generated: { body: [" · started by "] },
  deliverables_undated_owner: { title: [""] },
  escalation_cycle_undecided: { title: [""] },
  escalation_delivery_missed: { title: [" · ", END], body: [". ", " runs "] },
  handin_space_held: { body: [""] },
  item_rejected: { body: [". ", ": "] },
  member_unreachable: { title: [""] },
  task_unassigned: { body: [""] },
  tasks_handed_over: { title: [""], body: [" · by "] },
};

/** The kinds whose words are more than a name made short. */
const TOLD: Record<string, (told: Told) => Words | null> = {
  project_created({ title, body, read }) {
    const added = read(title, "", " added the project ");
    if (!added) return null;
    // "Reels for Diwali for Acme" can be cut in two places, so it isn't cut at all.
    const [project, whose, ...more] = added.rest.split(" for ");
    const cut = project && whose && more.length === 0 ? { project, client: whose } : null;
    const name = cut?.project ?? added.rest;
    const client = cut?.client ?? null;
    return {
      title: `${added.who} added ${name}`,
      // Alone it says what to do, as sent; several say it once, on their own line.
      detail: joined(client, body?.replace(/\.$/, "")),
      among: {
        line: `${added.who} added {n} projects`,
        note: "Set the amounts and billing categories",
        name,
        detail: client,
      },
    };
  },
  deliverable_not_priced({ title, body, who, alike }) {
    const project = /^(.+): a deliverable isn't priced$/.exec(title)?.[1];
    const [, item, cycle] =
      /^"(.+)" was added to (.+)\. Set its price in Billing\.$/.exec(body ?? "") ?? [];
    if (!who || !project || !item) return null;
    // One alert already stands for all of a project's new ones; with other news among them it has no number.
    if (alike === null) return { title, detail: body };
    return {
      title,
      detail: body,
      among: {
        adds: alike,
        line: `${who} added {n} deliverables`,
        note: "Set their prices",
        name: item,
        detail: joined(project, cycle),
      },
    };
  },
  client_admin_assigned({ title, body, read }) {
    const client = past(title, "You now run ");
    const given = read(body, "Handed to you by ", ".");
    // Several handed over at once are one alert already ("You now run 3 clients").
    if (!client || !given) return null;
    const line = `${given.who} handed you {n} clients`;
    return {
      title,
      detail: `Handed to you by ${given.who}`,
      among: { line, name: client, detail: null },
    };
  },
  task_admin_approved({ title, read }) {
    const approved = read(title, "Approved by ", ": ");
    if (!approved) return null;
    const { who, rest: name } = approved;
    // Waiting for the Owner's final approval is the hourglass.
    return {
      title: `${who} approved ${name}`,
      detail: null,
      among: { line: `${who} approved {n} tasks`, name, detail: null },
    };
  },
  task_submitted({ title, body, read }) {
    const task = past(title, "Done: ");
    const done = read(body, "", " marked it Done");
    if (!done) {
      // Handed on: whose turn it is, is the hourglass; why, stays.
      const why = /^Waiting for your (?:final approval|review) \((.+)\)\.$/.exec(body ?? "")?.[1];
      return why ? { title, detail: sentence(why) } : null;
    }
    const words = { title, detail: `${done.who}${done.rest}` };
    if (!task) return words;
    const line = `${done.who} finished {n} tasks`;
    return {
      ...words,
      among: { line, listed: listed(task, done.rest), name: task, detail: tag(done.rest) },
    };
  },
  task_completed({ title, body, read }) {
    const task = past(title, "Completed: ");
    if (!task || !body) return null;
    const done = read(body, "", " marked it done");
    if (!done) {
      // "Approved by the Owner.": they said yes to the work, they didn't do it.
      const line = "{n} tasks completed";
      const by = body.replace(/\.$/, "");
      return { title, detail: body, among: { line, each: by, name: task, detail: body } };
    }
    const line = `${done.who} completed {n} tasks`;
    return {
      title,
      detail: `${done.who} marked it done${done.rest}`,
      among: { line, listed: listed(task, done.rest), name: task, detail: tag(done.rest) },
    };
  },
  task_assigned({ title, body, read }) {
    const task = past(title, "New task: ");
    const given = read(body, "Assigned by ", " · ");
    if (!task || !given) return null;
    return {
      title,
      detail: `${given.who} · ${given.rest}`,
      among: {
        line: `{n} new tasks from ${given.who}`,
        name: task,
        detail: given.rest,
      },
    };
  },
  task_comment({ title, body, who, read }) {
    // A freelancer's words, written by their coordinator: "Kiran (via Asha): …". Among Asha's own comments
    // they would read as Asha's, so they always stand alone.
    const via = read(body, "", " (via ");
    const sent = via ? read(via.rest, "", "): ") : null;
    if (via && sent) return { title, detail: `${via.who} (via ${sent.who}): ${sent.rest}` };
    const said = read(body, "", ": ");
    if (!said) return null;
    const words = { title, detail: `${said.who}: ${said.rest}` };
    if (!who) return words;
    // "3 comments on Reel" keeps saying how many.
    const name = past(title, "Comment on ") ?? title;
    const line = `${who} commented on {n} tasks`;
    return { ...words, among: { line, name, detail: said.rest } };
  },
  task_request_created({ title, body, read }) {
    const task = past(title, "Suggested task: ");
    const idea = read(body, "", " suggested it");
    if (!task || !idea) return null;
    const client = idea.rest.replace(/\.$/, "").trim() || null;
    return {
      title,
      detail: `${idea.who} suggested it${idea.rest}`,
      among: { line: `${idea.who} suggested {n} tasks`, name: task, detail: client },
    };
  },
  escalation_not_noted({ title, body, shorten }) {
    const [, names, since] =
      /^(.+) ha(?:s|ve) not tapped Task Noted since (.+)\.$/.exec(body ?? "") ?? [];
    return names && since ? { title, detail: `${each(names, shorten)} · since ${since}` } : null;
  },
  absent_proposed: ({ title, body, shorten }) => ({ title, detail: body && each(body, shorten) }),
  deliverables_need_dates({ title, body }) {
    const todo = ". Set them on Today.";
    const asks = body?.endsWith(todo) ?? false;
    const clients = asks ? (body ?? "").slice(0, -todo.length) : (body ?? "");
    // The title says how many; each client's own number only when there are several.
    const one = !clients.includes(" · ");
    const whose = one ? clients.replace(/ \d+$/, "") : clients;
    return { title, detail: joined(whose, asks && "Set them on Today") };
  },
  reminder_event: ({ title, body }) => ({
    title,
    detail: body?.replace(/^Starts /, "").replace(/\.$/, "") ?? null,
  }),
  approval_reminder: ({ title, body }) => ({
    title,
    detail: body?.replaceAll(" waiting", "") ?? null,
  }),
  // The numbers are in the report it opens.
  eod_report_ready: ({ title }) => ({ title, detail: null }),
  // "Ravi requested leave", then its day, which decides it (and a split day's comp half). Why is one tap in
  // while it waits; once it is decided Approvals no longer lists it, so its alert is where that is read.
  leave_requested({ title, body, read, waiting }) {
    const asked = read(title, "", " ");
    if (!asked) return null;
    const [on = "", ...more] = (body ?? "").split(" · ");
    const half = /^comp in the (?:morning|afternoon)$/.test(more[0] ?? "") ? more.shift() : null;
    const day = joined(on, half);
    const why = waiting ? null : joined(...more);
    // MaxOff writes "asked to cancel their a half day".
    const what = asked.rest.replace(/^(asked to (?:cancel|change) their) a /, "$1 ");
    const line = what.startsWith("asked to cancel ")
      ? "asked to cancel {n} leaves"
      : what.startsWith("asked to change ")
        ? "asked to change {n} leaves"
        : "sent {n} leave requests";
    return {
      title: `${asked.who} ${what}`,
      detail: joined(day, why),
      among: {
        line: `${asked.who} ${line}`,
        listed: on ? [LEAVE_KINDS[what], on].filter(Boolean).join(" ") : sentence(what),
        name: day ?? sentence(what),
        detail: joined(day && sentence(what), why),
      },
    };
  },
  extra_work_submitted({ title, body, read }) {
    const added = read(title, "", " ");
    if (!added) return null;
    const [day = "", ...said] = (body ?? "").split(" · ");
    const what = sentence(added.rest);
    return {
      title: `${added.who} ${added.rest}`,
      // The day, then what they say they worked on.
      detail: body,
      among: {
        line: `${added.who} added {n} extra work notes`,
        name: day || what,
        detail: joined(day && what, ...said),
      },
    };
  },
  expense_submitted({ title, body, read }) {
    const added = read(title, "", " added an expense claim");
    if (!added) return null;
    return {
      title: `${added.who} added an expense claim`,
      detail: body,
      among: {
        line: `${added.who} added {n} expense claims`,
        name: body ?? "Expense claim",
        detail: null,
      },
    };
  },
  // The Owner's answers to an Admin's own requests share a line only when the answer is the same, and the
  // line says it: an absence never stands behind "approved", nor a refusal behind an approval. An answer to
  // an extra work note has the Owner's own words in it, which no page shows, so each stands alone.
  attendance_decided({ title, body, who }) {
    const [, day, how, what] = /^(.+?): (approved as|corrected to) (.+)$/.exec(title) ?? [];
    if (!who || !day || !what) return null;
    const line =
      how === "approved as"
        ? `${who} approved {n} of your days as ${what}`
        : `${who} corrected {n} of your days to ${what}`;
    return { title, detail: body, among: { line, name: day, detail: body } };
  },
  leave_decided({ title, body, who }) {
    // "Cancellation not approved" isn't an approval, and an approved change isn't new leave: they stand alone.
    const answer = /(?<! not| change) (approved|rejected)$/.exec(title)?.[1];
    if (!who || !answer || !body) return null;
    const [day = "", ...why] = body.split(" · ");
    const line = `${who} ${answer} {n} of your leave requests`;
    return { title, detail: body, among: { line, name: day, detail: joined(title, ...why) } };
  },
  expense_decided({ title, body, who }) {
    const answer = /^Expense claim (approved|rejected|paid)$/.exec(title)?.[1];
    if (!who || !answer || !body) return null;
    // "Travel · Auto to the shoot · 24 Dec · No receipt": the claim up to its date, then the answer's own
    // words. An alert sent before 25 Dec 2026 starts with the date.
    const [, claim, why] = CLAIM.exec(body) ?? [];
    const line = `${who} ${answer} {n} of your expense claims`;
    return { title, detail: body, among: { line, name: claim ?? body, detail: why ?? null } };
  },
};

/** A list of names ("Sana Q (22 Dec), Joel D (22 Dec)"), each made short. */
function each(names: string, shorten: Told["shorten"]): string {
  return names
    .split(", ")
    .map((name) => shorten(name, ""))
    .join(", ");
}

function wordsOf(kind: string, told: Told): Words {
  const own = TOLD[kind]?.(told);
  if (own) return own;
  const { title, body, who, read, shorten } = told;
  const did = DID[kind];
  const doer = did ? read(title, "", did.before) : null;
  if (did && doer && (!did.after || doer.rest.endsWith(did.after))) {
    const name = did.after ? doer.rest.slice(0, -did.after.length) : doer.rest;
    return {
      title: `${doer.who}${did.before}${doer.rest}`,
      detail: body,
      among: { line: `${doer.who} ${did.line}`, name, detail: body },
    };
  }
  const named = NAMED[kind];
  const placed = (text: string, place: Place | undefined) =>
    place ? shorten(text, ...place) : text;
  const words = {
    title: placed(title, named?.title),
    detail: body && placed(body, named?.body),
  };
  const labelled = LABELLED[kind];
  const name = labelled ? past(title, labelled.label) : null;
  if (labelled && name && who) {
    const among = { line: `${who} ${labelled.line}`, name, detail: words.detail };
    return { ...words, among };
  }
  return words;
}

const FOR_WHOM = " · for ";

/** Lines MaxOff wrote under each other, on one line; a comment's own line breaks are its writer's. */
const onOneLine = (kind: string, body: string) =>
  kind === "task_comment" ? body : body.split(/\s*\n\s*/).join(" · ");

/** A page of the caller's alerts as the Owner and Admins read them. */
export function calmPage(page: {
  rows: readonly StoredAlert[];
  /** The active team's full names, for short ones that can't be mistaken for another's. */
  roster: readonly string[];
  next: AlertsCursor | null;
}): { rows: AlertLine[]; next: AlertsCursor | null } {
  const short = nameShortener(page.roster);
  const lines = page.rows.map((row): AlertLine => {
    // The longest name first, so "Ravi Kumar" is never read as somebody called "Ravi K".
    const names = [...new Set([...page.roster, row.actor?.name ?? ""])]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const nameAt = (text: string, index: number) => {
      const name = names.find(
        (full) =>
          text.startsWith(full, index) &&
          !/[\p{L}\p{M}\p{N}]/u.test(text.charAt(index + full.length)),
      );
      return name ? { who: short(name), end: index + name.length } : null;
    };
    const shorten: Told["shorten"] = (text, marker, then) => {
      const fits = (end: number) =>
        then === undefined || (then === END ? end === text.length : text.startsWith(then, end));
      let at = marker ? text.indexOf(marker) : 0;
      while (at >= 0) {
        const from = at + marker.length;
        const found = nameAt(text, from);
        if (found && fits(found.end))
          return text.slice(0, from) + found.who + text.slice(found.end);
        at = marker ? text.indexOf(marker, from) : -1;
      }
      return text;
    };
    const read: Told["read"] = (text, before, after) => {
      if (!text?.startsWith(before)) return null;
      const found = nameAt(text, before.length);
      return found && text.startsWith(after, found.end)
        ? { who: found.who, rest: text.slice(found.end + after.length) }
        : null;
    };
    const { title: stored, count } = entryTitle(row);
    const title = twelveHourTimes(stored);
    // A freelancer's alert, sent to their coordinator, ends with whom it is for ("… · for Ravi Kumar").
    const forWhom = title.lastIndexOf(FOR_WHOM) + FOR_WHOM.length;
    const whom = forWhom < FOR_WHOM.length ? null : nameAt(title, forWhom);
    const who = row.actor?.name ? short(row.actor.name) : null;
    const { among, ...words } = wordsOf(row.kind, {
      title: whom?.end === title.length ? title.slice(0, forWhom) + whom.who : title,
      body: row.body ? onOneLine(row.kind, twelveHourTimes(row.body)) : null,
      who,
      waiting: row.waiting,
      alike: row.runKinds.length > 1 || !row.oneActor ? null : row.runSize,
      read,
      shorten,
    });
    const by = row.actor ? `${toISTDate(row.createdAt)}|${row.actor.id}` : null;
    return {
      id: row.id,
      createdAt: row.createdAt,
      opens: row.link !== null,
      runSize: row.runSize,
      unread: row.runUnread.length > 0,
      waiting: row.waiting,
      actor: row.actor,
      ...words,
      count,
      kin: by && `${by}|${row.kind}`,
      more: row.more,
      among:
        among && by ? { key: `${by}|${among.line}`, record: row.record ?? row.id, ...among } : null,
    };
  });
  return { rows: lines, next: page.next };
}
