import { z } from "zod";

import { formatIST, istDayStart } from "@/core/time";

import { heldBackLabel } from "./digest-content";
import {
  BRAND_RED,
  emailDocument,
  escapeHtml,
  headerSafe,
  type NotificationEmail,
  openUrl,
} from "./email-content";

/**
 * The Owner's morning message (v3.1 "One truth", spec §B; PRODUCT §2.1, WORKFLOWS §9), written by
 * `digest_daily` at 08:00 IST (kind `owner_digest`, payload version 2 from
 * `app.morning_message_payload`). One message, told once: the decisions that wait (the same number
 * as Approvals), who is behind on deliverables (the By Admin rule), overdue tasks (never one handed
 * in), and one line on yesterday (a waiting day is "waiting", never present). Counts and names only,
 * never an amount.
 *
 * **It goes out as a push only** (owner, 23 Dec 2026), in the database's own words
 * (`app.morning_message_title` and `_text`). This file is the same message as an email, each line
 * with its screen: `/diagnostics/morning` shows it. Pure: the caller hands in the origin. A digest
 * queued before v3.1 (no `version`) still renders through `digest-content.ts`.
 */
const count = z.number().int().min(0);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const morningPayloadSchema = z.object({
  version: z.literal(2),
  date: isoDate,
  yesterday: isoDate,
  decisions: z.object({
    total: count,
    attendance: count,
    early_leave: count,
    extra_work: count,
    leave: count,
    expense_claims: count,
    tasks: count,
  }),
  behind: z
    .array(
      z.object({
        admin_id: z.uuid().nullable(),
        name: z.string().max(200).nullable(),
        overdue: count,
        // Advisor 30 Nov: still not done after the Admin was told and the threshold passed.
        escalated: count.default(0),
        told_days: count.nullable().default(null),
      }),
    )
    .max(200),
  tasks_overdue: count,
  yesterday_line: z.object({
    in: count,
    absent: count,
    on_leave: count,
    waiting: count,
    deliverables_done: count,
    tasks_completed: count,
  }),
  held_back: z
    .array(
      z.object({ kind: z.string().max(100), description: z.string().max(500).nullable(), count }),
    )
    .max(100)
    .default([]),
  unreachable: z
    .object({ count, names: z.array(z.string().max(200)).max(5), more: count })
    .default({ count: 0, names: [], more: 0 }),
});

export type MorningPayload = z.infer<typeof morningPayloadSchema>;

/** A version-2 payload, checked; null for anything else (an older digest, or garbage). */
export function parseMorningPayload(value: unknown): MorningPayload | null {
  const parsed = morningPayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** "3 decisions wait for you": the push title and the email's first line (app.morning_message_title). */
export function decisionsLine(total: number): string {
  if (total === 0) return "Nothing waits for you";
  return total === 1 ? "1 decision waits for you" : `${total} decisions wait for you`;
}

/** "Ravi: 5 overdue"; the Owner's own clients (run by him or with no Admin) read "Yours", as on every screen (v3.0.1). */
export function behindLine(row: MorningPayload["behind"][number]): string {
  return `${row.admin_id === null ? "Yours" : (row.name ?? "An Admin")}: ${row.overdue} overdue`;
}

/** "2 escalated (told 2 days ago)": the Admin was told and the threshold passed; null when none. */
export function escalatedWords(row: MorningPayload["behind"][number]): string | null {
  if (row.escalated <= 0) return null;
  const days = row.told_days ?? 0;
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `${row.escalated} escalated (told ${when})`;
}

/** "5 in, 1 absent, 12 deliverables done": zero parts left out, except "in" and deliverables done. */
export function yesterdayLine(y: MorningPayload["yesterday_line"]): string {
  const parts = [`${y.in} in`];
  if (y.absent > 0) parts.push(`${y.absent} absent`);
  if (y.on_leave > 0) parts.push(`${y.on_leave} on leave`);
  if (y.waiting > 0) parts.push(`${y.waiting} waiting`);
  parts.push(
    `${y.deliverables_done} ${y.deliverables_done === 1 ? "deliverable" : "deliverables"} done`,
  );
  return parts.join(", ");
}

export function morningSubject(date: string): string {
  return `Good morning · ${formatIST(istDayStart(date), "EEE d MMM")}`;
}

/** `alert`: the urgent part after the text, shown red (the colour rule: urgent, with words). */
export type MorningLine = { text: string; link: string | null; alert?: string | null };
export type MorningSection = { heading: string; lines: MorningLine[] };

/**
 * The message's sections, in order. Each line opens the screen that answers it: decisions →
 * Approvals; an Admin behind → Reports' By Admin view; overdue tasks → all tasks, Overdue;
 * yesterday → its end-of-day report; can't be reached → Settings → Notifications.
 */
export function morningSections(payload: MorningPayload): MorningSection[] {
  const sections: MorningSection[] = [
    {
      heading: decisionsLine(payload.decisions.total),
      lines: payload.decisions.total > 0 ? [{ text: "Open Approvals", link: "/approvals" }] : [],
    },
  ];
  const behind: MorningLine[] = payload.behind.map((row) => ({
    text: behindLine(row),
    alert: escalatedWords(row),
    link: "/reports/client-work?view=admin",
  }));
  if (payload.tasks_overdue > 0) {
    behind.push({
      text: `Tasks: ${payload.tasks_overdue} overdue`,
      link: "/tasks/all?overdue=overdue",
    });
  }
  if (behind.length > 0) sections.push({ heading: "Who is behind", lines: behind });
  sections.push({
    heading: "Yesterday",
    lines: [
      {
        text: yesterdayLine(payload.yesterday_line),
        link: `/reports/end-of-day/${payload.yesterday}`,
      },
    ],
  });
  if (payload.unreachable.count > 0) {
    const names = payload.unreachable.names.join(", ");
    const more = payload.unreachable.more > 0 ? ` +${payload.unreachable.more} more` : "";
    sections.push({
      heading: "People",
      lines: [
        {
          text: `Can't be reached: ${payload.unreachable.count}${names ? ` (${names}${more})` : ""}`,
          link: "/settings/notifications",
        },
      ],
    });
  }
  const held = payload.held_back.filter((row) => row.count > 0);
  if (held.length > 0) {
    sections.push({
      heading: "Emails held back yesterday by the daily limit",
      lines: held.map((row) => ({
        text: `${heldBackLabel(row.kind, row.description)}: ${row.count}`,
        link: null,
      })),
    });
  }
  return sections;
}

const FOOTER =
  "MaxOff sends this message to the Owner every morning at 08:00 IST. It holds counts only, never an amount.";

export function renderMorningEmail(payload: MorningPayload, origin: string): NotificationEmail {
  const title = morningSubject(payload.date);
  const subject = headerSafe(title);
  const sections = morningSections(payload);
  const text = [
    title,
    ...sections.flatMap((section) => [
      "",
      section.heading,
      ...section.lines.map((item) => {
        const words = item.alert ? `${item.text} · ${item.alert}` : item.text;
        return item.link ? `${words}: ${openUrl(origin, item.link)}` : words;
      }),
    ]),
    "",
    `Open Today: ${openUrl(origin, "/today")}`,
    "",
    FOOTER,
  ].join("\n");

  // An escalated part: neutral link text, then the urgent words in red and bold (never colour alone).
  const alertHtml = (item: MorningLine) =>
    item.alert ? ` · <strong style="color:${BRAND_RED}">${escapeHtml(item.alert)}</strong>` : "";
  // The colour rule (ADR-0015): links are neutral; red is only the escalated words (urgent, with words).
  const lineHtml = (item: MorningLine) =>
    item.link
      ? `<p style="margin:0 0 8px;font-size:15px;line-height:22px"><a href="${escapeHtml(openUrl(origin, item.link))}" style="color:#18181b;text-decoration:underline">${escapeHtml(item.text)}${alertHtml(item)}</a></p>`
      : `<p style="margin:0 0 8px;font-size:15px;line-height:22px;color:#3f3f46">${escapeHtml(item.text)}${alertHtml(item)}</p>`;
  const body = sections.map((section) =>
    [
      '<tr><td style="padding:16px 0 8px;border-top:1px solid #e4e4e7">',
      `<h2 style="margin:0 0 8px;font-size:16px;line-height:24px;color:#18181b">${escapeHtml(section.heading)}</h2>`,
      ...section.lines.map(lineHtml),
      "</td></tr>",
    ].join(""),
  );
  const html = emailDocument(subject, 12, [
    `<tr><td style="padding-bottom:16px"><h1 style="margin:0;font-size:18px;line-height:26px;color:#18181b">${escapeHtml(title)}</h1></td></tr>`,
    ...body,
    `<tr><td style="padding:16px 0 0;border-top:1px solid #e4e4e7"><p style="margin:0;font-size:15px;line-height:22px"><a href="${escapeHtml(openUrl(origin, "/today"))}" style="color:#18181b;font-weight:600;text-decoration:underline">Open Today</a></p></td></tr>`,
    `<tr><td style="padding-top:16px;font-size:12px;line-height:18px;color:#71717a">${escapeHtml(FOOTER)}</td></tr>`,
  ]);
  return { subject, text, html };
}
