import { describe, expect, it, vi } from "vitest";

import { SETTINGS_SECTIONS, settingsSectionsFor } from "@/core/ui/shell/nav";
import type { ISODate } from "@/core/time";

import { toSettingsOverview } from "@/modules/settings";

import { settingsLines } from "./line-words";

vi.mock("server-only", () => ({}));

const TODAY = "2026-12-23" as ISODate;
const app = { clientId: "x.apps.googleusercontent.com", clientSecret: "secret" };
const DRIVE_ON = {
  mode: "on" as const,
  tokenKey: "k",
  apps: { main: app, personal: null },
  connectWith: { app: "main" as const, client: app },
  personalFaults: [],
};
const TB = 1024 ** 4;

const drive = (over: Record<string, unknown> = {}) => ({
  state: "connected",
  google_email: "studio@example.com",
  quota_total_bytes: 2 * TB,
  quota_used_bytes: 0.8 * TB,
  oauth_app: "main",
  grant_ends_at: null,
  ...over,
});

/** `settings_overview()` for the Owner, as the approved picture has it. */
const OWNER = {
  company: "Pixora Clips",
  weekly_off_days: [0],
  next_holiday: { date: "2026-12-25", name: "Christmas" },
  working_hours_on: true,
  work_start_time: "10:00:00",
  work_end_time: "18:00:00",
  late_grace_minutes: 15,
  two_step: false,
  unreachable: 2,
  emails_held_today: 0,
  job_titles: 5,
  receipt_above: 500,
  pay_day: 1,
  task_types: 7,
  fields: { client: 2, contact: 1, task: 1 },
  stage_presets: 3,
  templates: 6,
  drive: drive(),
};
const ADMIN = {
  unreachable: 1,
  job_titles: 5,
  fields: { client: 2, contact: 1, task: 1 },
  stage_presets: 3,
  templates: 6,
};

const lines = (
  over: Record<string, unknown> = {},
  how: Partial<Parameters<typeof settingsLines>[1]> = {},
) =>
  settingsLines(toSettingsOverview({ ...OWNER, ...over }), {
    today: TODAY,
    owner: true,
    notSetUp: false,
    drive: DRIVE_ON,
    ...how,
  });
const line = (
  key: string,
  over: Record<string, unknown> = {},
  how: Partial<Parameters<typeof settingsLines>[1]> = {},
) => lines(over, how)[key];

describe("settingsLines (owner-approved 23 Dec 2026)", () => {
  it("says what is set now, for each of the Owner's sections, as the approved picture", () => {
    expect(
      Object.fromEntries(Object.entries(lines()).map(([key, value]) => [key, value.text])),
    ).toEqual({
      company: "Pixora Clips",
      "days-off": "Sunday · next Fri 25 Dec, Christmas",
      thresholds: "10 am – 6 pm · late after 15 min",
      notifications: "2 can’t be reached",
      "job-titles": "5 titles",
      "sign-in": "Two-step sign-in is off",
      expenses: "Receipt above ₹500 · pay day the 1st",
      "task-types": "7 types",
      "custom-fields": "2 on clients · 1 on contacts · 1 on tasks",
      templates: "3 presets · 6 templates",
      drive: "1.2 TB free of 2 TB",
    });
  });

  it("has a line for every section of the menu, the Owner's eleven and an Admin's four", () => {
    expect(Object.keys(lines()).sort()).toEqual(SETTINGS_SECTIONS.map((s) => s.key).sort());
    const admin = settingsLines(toSettingsOverview(ADMIN), {
      today: TODAY,
      owner: false,
      notSetUp: false,
      drive: DRIVE_ON,
    });
    expect(Object.keys(admin).sort()).toEqual(
      settingsSectionsFor("admin")
        .map((s) => s.key)
        .sort(),
    );
    expect(admin.notifications).toEqual({ text: "1 can’t be reached", needs: true });
  });

  it("says whether two-step sign-in is on, and never in amber: off is a choice", () => {
    expect(line("sign-in", { two_step: true })).toEqual({ text: "Two-step sign-in is on" });
    expect(line("sign-in")).toEqual({ text: "Two-step sign-in is off" });
  });

  it("is amber only where somebody must act", () => {
    const needs = Object.entries(lines({ emails_held_today: 3 }))
      .filter(([, value]) => value.needs)
      .map(([key]) => key);
    expect(needs).toEqual(["notifications"]);
  });

  it("leaves a section without its fact to the line it has", () => {
    expect(
      settingsLines(toSettingsOverview({}), {
        today: TODAY,
        owner: true,
        notSetUp: false,
        drive: DRIVE_ON,
      }),
    ).toEqual({});
  });

  it("refuses an answer that is not the function's", () => {
    expect(() => toSettingsOverview({ unreachable: "two" })).toThrow();
    expect(() => toSettingsOverview(null)).toThrow();
  });
});

describe("the days off line", () => {
  it("shortens two weekly days, and says when there is none", () => {
    expect(line("days-off", { weekly_off_days: [0, 6] })?.text).toBe(
      "Sat and Sun · next Fri 25 Dec, Christmas",
    );
    expect(line("days-off", { weekly_off_days: [] })?.text).toBe(
      "No weekly day off · next Fri 25 Dec, Christmas",
    );
  });
  it("says today's own holiday as today", () => {
    expect(line("days-off", { next_holiday: { date: TODAY, name: "Eve" } })?.text).toBe(
      "Sunday · today, Eve",
    );
  });
  it("names next year's holiday without the year, and one over a year away with it", () => {
    const next = (date: string) =>
      line("days-off", { next_holiday: { date, name: "New Year" } })?.text;
    expect(next("2027-01-01")).toBe("Sunday · next Fri 1 Jan, New Year");
    expect(next("2028-01-01")).toBe("Sunday · next Sat 1 Jan 2028, New Year");
  });
  it("says the weekly day alone when no holiday is ahead", () => {
    expect(line("days-off", { next_holiday: null })?.text).toBe("Sunday");
  });
});

describe("the notifications line", () => {
  it("adds today's held emails, in amber, and drops only the word “today” on a narrow phone", () => {
    expect(line("notifications", { emails_held_today: 3 })).toEqual({
      text: "2 can’t be reached · 3 emails held back",
      more: " today",
      needs: true,
    });
    expect(line("notifications", { unreachable: 0, emails_held_today: 1 })).toEqual({
      text: "1 email held back today",
      needs: true,
    });
  });
  it("says the good news, for everyone or for an Admin's own people", () => {
    expect(line("notifications", { unreachable: 0 })).toEqual({ text: "Everyone can be reached" });
    expect(line("notifications", { unreachable: 0 }, { owner: false })).toEqual({
      text: "Everyone on your tasks can be reached",
    });
  });
  it("never says everyone can be reached while the server can't send", () => {
    expect(line("notifications", { unreachable: 0 }, { notSetUp: true })).toEqual({
      text: "Not fully set up on the server",
      needs: true,
    });
    expect(line("notifications", {}, { notSetUp: true })?.text).toBe("2 can’t be reached");
  });
});

describe("the other lines", () => {
  it("says the working hours as Thresholds does, or that they are off", () => {
    expect(line("thresholds", { work_start_time: "09:30:00", late_grace_minutes: 0 })?.text).toBe(
      "9:30 am – 6 pm · late after 0 min",
    );
    expect(line("thresholds", { working_hours_on: false })?.text).toBe("Working hours off");
  });
  it("says the receipt rule and the pay day in words", () => {
    expect(line("expenses", { receipt_above: 1500.5, pay_day: 22 })?.text).toBe(
      "Receipt above ₹1,500.50 · pay day the 22nd",
    );
    expect(line("expenses", { receipt_above: 0, pay_day: 13 })?.text).toBe(
      "Receipt for every claim · pay day the 13th",
    );
    for (const [day, words] of [
      [2, "2nd"],
      [3, "3rd"],
      [11, "11th"],
      [12, "12th"],
      [21, "21st"],
      [23, "23rd"],
      [28, "28th"],
    ] as const) {
      expect(line("expenses", { pay_day: day })?.text).toMatch(new RegExp(`the ${words}$`));
    }
  });
  it("counts one, many and none", () => {
    expect(line("job-titles", { job_titles: 1 })?.text).toBe("1 title");
    expect(line("job-titles", { job_titles: 0 })?.text).toBe("None yet");
    expect(line("task-types", { task_types: 1 })?.text).toBe("1 type");
    expect(line("task-types", { task_types: 0 })?.text).toBe("None yet");
    expect(line("templates", { stage_presets: 1, templates: 0 })?.text).toBe(
      "1 preset · 0 templates",
    );
    expect(line("templates", { stage_presets: 0, templates: 0 })?.text).toBe("None yet");
  });
  it("names the fields by what they are for while it fits a phone, then only counts them", () => {
    expect(line("custom-fields", { fields: {} })?.text).toBe("None yet");
    expect(line("custom-fields", { fields: { item: 1 } })?.text).toBe("1 on deliverables");
    expect(
      line("custom-fields", { fields: { client: 2, contact: 1, project: 3, item: 2, task: 1 } })
        ?.text,
    ).toBe("9 fields");
  });
  it("counts an Admin only the fields their page shows", () => {
    expect(
      line("custom-fields", { fields: { client: 1, project: 4, item: 2 } }, { owner: false })?.text,
    ).toBe("1 on clients");
  });
});

describe("the Google Drive line", () => {
  it("says the space left, amber from 80 % used", () => {
    expect(line("drive")).toEqual({ text: "1.2 TB free of 2 TB", needs: false });
    expect(line("drive", { drive: drive({ quota_used_bytes: 1.7 * TB }) })).toEqual({
      text: "307 GB free of 2 TB",
      needs: true,
    });
    expect(line("drive", { drive: drive({ quota_total_bytes: null }) })).toEqual({
      text: "Connected",
    });
  });
  it("says what the connection needs", () => {
    expect(line("drive", { drive: drive({ state: "needs_reconnect" }) })).toEqual({
      text: "Needs reconnecting",
      needs: true,
    });
    expect(line("drive", { drive: drive({ state: "disconnected" }) })).toEqual({
      text: "Not connected",
    });
  });
  it("asks for the reconnect that page asks for, although it still works", () => {
    const own = {
      ...DRIVE_ON,
      apps: { main: app, personal: app },
      connectWith: { app: "personal" as const, client: app },
    };
    expect(line("drive", {}, { drive: own })).toEqual({ text: "Reconnect once", needs: true });
    expect(line("drive", { drive: drive({ grant_ends_at: "2027-01-03T06:00:00Z" }) })).toEqual({
      text: "Reconnect before Sun 3 Jan",
      needs: true,
    });
  });
  it("says when the settings that renew it are missing on the server", () => {
    const lost = { ...DRIVE_ON, apps: { main: null, personal: app } };
    expect(line("drive", {}, { drive: lost })).toEqual({
      text: "Not fully set up on the server",
      needs: true,
    });
  });
  it("without Google's settings here, says only what the connection is", () => {
    expect(line("drive", {}, { drive: { mode: "off", reason: "" } })?.text).toBe(
      "1.2 TB free of 2 TB",
    );
  });
});
