import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SHARED_SCREENS, SPEED_METRICS } from "../src/core/observability/screen-speed";
import { MEMBER_ROLES, type PermissionKey, ROLE_GRANTS } from "../src/core/permissions";
import {
  isOlder,
  isSlower,
  newestVersions,
  sentryHost,
  speedQueries,
  speedReport,
  speedRows,
} from "../scripts/lib/phone-speed.mjs";

/**
 * With one Owner, a time for a screen only the Owner opens would say who opened it (the measure
 * must name no person, owner 2 Dec 2026). So the list of timed screens is held to the pages and
 * the permission each one asks for.
 */
describe("the timed screens", () => {
  const APP = join(process.cwd(), "src/app/(main)/(app)");
  /** Not screens a person waits on: a pass-through, the refusal, and the old paths that redirect. */
  const NOT_SCREENS = [
    "/open",
    "/forbidden",
    "/clients/:id/activity",
    "/clients/:id/brand",
    "/clients/:id/projects",
    "/settings/sign-in",
    "/settings/stage-presets",
  ];
  /** A page's gate when it has no `requirePermission` of its own: the shared one it calls. */
  const GATES: readonly [call: string, file: string][] = [
    ["loadHistoryPerson(", "people/[id]/person.ts"],
    ["loadClientWork(", "clients/[id]/client.ts"],
    ["loadClient(", "clients/[id]/client.ts"],
  ];
  const read = (path: string) => readFileSync(join(APP, path), "utf8");

  /** The permissions the first gate in this source asks for (any one of them opens the page). */
  const asked = (source: string): string[] => {
    const [, keys = ""] = /requirePermission\(\s*(\[[^\]]*\]|"[^"]+")/.exec(source) ?? [];
    return [...keys.matchAll(/"([^"]+)"/g)].map(([, key]) => key!);
  };

  /** Every page's folder, from the signed-in app's root. */
  const pages = (folder = ""): string[] =>
    readdirSync(join(APP, folder), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const child = join(folder, entry.name);
        return [...(existsSync(join(APP, child, "page.tsx")) ? [child] : []), ...pages(child)];
      });

  const screens = pages().map((folder) => {
    const page = read(join(folder, "page.tsx"));
    const own = asked(page);
    const shared = GATES.find(([call]) => page.includes(call));
    const gate = shared && read(shared[1]);
    const keys =
      own.length > 0
        ? own
        : gate
          ? asked(gate.slice(gate.indexOf(`const ${shared[0].slice(0, -1)}`)))
          : [];
    const everyone = keys.length === 0 && page.includes("requireMember(");
    const roles = MEMBER_ROLES.filter(
      (role) => everyone || keys.some((key) => ROLE_GRANTS[role].includes(key as PermissionKey)),
    );
    const parts = folder.split("/").filter((part) => !part.startsWith("("));
    const screen = `/${parts.map((part) => (part.startsWith("[") ? ":id" : part)).join("/")}`;
    return { screen, roles };
  });

  it("know who opens each page", () => {
    expect(screens.length).toBeGreaterThan(50);
    const unknown = screens.filter(
      ({ screen, roles }) => roles.length === 0 && !NOT_SCREENS.includes(screen),
    );
    expect(unknown, "add its gate above").toEqual([]);
    const only = (screen: string) => screens.find((page) => page.screen === screen)?.roles;
    expect(only("/people/:id/month")).toEqual(["owner"]);
    expect(only("/reports/revenue")).toEqual(["owner"]);
    expect(only("/clients/:id/about")).toEqual(["owner", "admin"]);
  });

  it("are every screen more than one role opens, and none of the Owner's own", () => {
    const shared = screens
      .filter(({ screen, roles }) => roles.length > 1 && !NOT_SCREENS.includes(screen))
      .map(({ screen }) => screen);
    expect([...SHARED_SCREENS].sort()).toEqual(shared.sort());
  });
});

/** The day-after report (`scripts/phone-speed.mjs`): what it asks for, reads and says. */
describe("phone speed report", () => {
  const scope = { org: "pixora", days: 14, how: "tap" };
  const asks = (path: string) => new URL(path, "https://s.io").searchParams;

  it("asks for the two metrics the app sends, warm server, a row a screen of one version", () => {
    const names = (["answer", "finished"] as const).map((time) => {
      const queries = speedQueries(time, { ...scope, version: "v4.11.0" });
      const [named, filtered] = queries.map(({ path }) => asks(path));
      expect(named!.get("dataset")).toBe("tracemetrics");
      expect(named!.getAll("field")[0]).toBe("screen");
      expect(named!.get("query")).toBe("how:tap server:warm version:v4.11.0");
      expect(named!.get("environment")).toBe("production");
      return /metric\.name:(\S+)/.exec(filtered!.get("query") ?? "")?.[1];
    });
    expect(names).toEqual([...SPEED_METRICS]);
    // First, which versions the phones ran.
    const [versions] = speedQueries("finished", scope);
    expect(asks(versions!.path).getAll("field")[0]).toBe("version");
    expect(asks(versions!.path).get("query")).toBe("how:tap server:warm");
  });

  it("asks the account's own region", () => {
    expect(sentryHost("https://k@o1.ingest.de.sentry.io/2")).toBe("https://de.sentry.io");
    expect(sentryHost("https://k@o1.ingest.us.sentry.io/2")).toBe("https://us.sentry.io");
    expect(sentryHost("https://k@o1.ingest.sentry.io/2")).toBe("https://sentry.io");
    expect(sentryHost(undefined)).toBe("https://sentry.io");
  });

  const form = { label: "screen", median: "p50(value)", opens: "count(value)" };
  const answered = (screen: unknown, median: unknown = 410.2, opens: unknown = 52) => ({
    screen,
    "p50(value)": median,
    "count(value)": opens,
  });

  it("reads only whole rows, and only the app's own names: anyone can send to a public address", () => {
    const row = answered;
    const data = [
      row("/tasks/:id"),
      row(null),
      row("/today", null, "x"),
      row("/calendar", null),
      row("/people", "410.2"),
      row("[a link](https://evil.example)"),
      row("/tasks |\n::warning::made up"),
    ];
    expect(speedRows({ data }, form)).toEqual([{ name: "/tasks/:id", median: 410.2, opens: 52 }]);
    expect(speedRows({}, form)).toEqual([]);
    const versions = [
      { version: "v4.11.0", a: 1, b: 2 },
      { version: "v4 | bad", a: 1, b: 2 },
    ];
    expect(
      speedRows({ data: versions }, { label: "version", median: "a", opens: "b" }),
    ).toHaveLength(1);
  });

  it("does not take rows it cannot read for no times: Sentry meant something else by the query", () => {
    expect(speedRows({ data: [answered("/today", null), answered("/tasks", null)] }, form)).toBe(
      null,
    );
    expect(speedRows({ data: [{ transaction: "/tasks" }] }, form)).toBe(null);
    expect(speedRows({ data: [] }, form)).toEqual([]);
  });

  it("times every screen the app can send", () => {
    const data = SHARED_SCREENS.map((screen) => answered(screen));
    expect(speedRows({ data }, form)).toHaveLength(SHARED_SCREENS.length);
  });

  it("knows v4.10.0 comes after v4.9.2, and compares releases only", () => {
    expect(newestVersions(["v4.9.2", "v4.10.0", "staging · 36b4b95", "v4.10.0", "local"])).toEqual([
      "v4.10.0",
      "v4.9.2",
    ]);
  });

  it("compares with an earlier version only: beside itself, a slow one is never slower", () => {
    expect(isOlder("v4.9.2", "v4.10.0")).toBe(true);
    expect(isOlder("v4.10.0", "v4.10.0")).toBe(false);
    expect(isOlder("v4.11.0", "v4.10.0")).toBe(false);
  });

  it("calls slower what the release rule calls slower", () => {
    expect(isSlower(560, 450)).toBe(true); // over 100 ms
    expect(isSlower(360, 300)).toBe(true); // 60 ms and 20 %
    expect(isSlower(340, 300)).toBe(false); // under 50 ms
    expect(isSlower(860, 800)).toBe(false); // 60 ms but 7.5 %
    expect(isSlower(300, 400)).toBe(false);
  });

  const row = (name: string, median: number, opens = 77) => ({ name, median, opens });

  it("says what is slower and over the cap, and never how often a screen was opened", () => {
    const report = speedReport({
      now: "v4.11.0",
      before: "v4.10.0",
      how: "tap",
      answer: [row("/tasks", 210), row("/calendar", 340), row("/clients/items", 900, 3)],
      finished: [row("/tasks", 640), row("/calendar", 500), row("/clients/items", 1500, 3)],
      was: [row("/tasks", 420), row("/calendar", 510)],
    });
    expect(report.slower).toEqual(["/tasks"]);
    expect(report.overCap).toEqual(["/calendar"]);
    expect(report.text).toContain("Compared 2 of 3 screens with v4.10.0: slower: /tasks.");
    expect(report.text).toContain("Held 2 of 3 to the 300 ms cap: over it: /calendar.");
    expect(report.text).toContain("| /tasks | 210 | 640 | 420 | slower than v4.10.0 |");
    expect(report.text).toContain("| /calendar | 340 | 500 | 510 | over the 300 ms cap |");
    expect(report.text).toContain("| /clients/items | few | few | – |  |");
    expect(report.text).not.toMatch(/77|900|1500/);
  });

  it("names a screen opened often before and not once since", () => {
    const { text, compared } = speedReport({
      now: "v4.11.0",
      before: "v4.10.0",
      how: "tap",
      answer: [row("/tasks", 210)],
      finished: [row("/tasks", 430)],
      was: [row("/tasks", 420), row("/my-day", 400), row("/people", 390, 4)],
    });
    expect(compared).toBe(1);
    expect(text).toContain("Compared 1 of 1 screens with v4.10.0: none is slower.");
    expect(text).toContain("No times in v4.11.0 yet, though opened often in v4.10.0: /my-day.");
    expect(text).toContain("| /my-day | – | – | 400 | no times in v4.11.0 |");
    // One that few opened before either says nothing.
    expect(text).not.toContain("/people");
  });

  it("does not hold opening the app to the cap, which is for a tap", () => {
    const { text, overCap } = speedReport({
      now: "v4.11.0",
      before: "v4.10.0",
      how: "launch",
      answer: [row("/today", 650)],
      finished: [row("/today", 1_110)],
      was: [row("/today", 1_100)],
    });
    expect(overCap).toEqual([]);
    expect(text).toContain("Compared 1 of 1 screens with v4.10.0: none is slower.");
    expect(text).not.toContain("cap");
  });

  it("never says all is well when it judged nothing", () => {
    const few = {
      now: "v4.11.0",
      before: "v4.10.0",
      how: "tap",
      answer: [row("/tasks", 210, 4)],
      finished: [row("/tasks", 640, 4)],
      was: [row("/tasks", 420)],
    };
    const early = speedReport(few).text;
    expect(early).toContain("Nothing to compare yet: no screen has 20 openings in both versions.");
    expect(early).toContain("Nothing to hold to the 300 ms cap yet.");
    expect(early).not.toContain("none is");

    const first = speedReport({ ...few, before: undefined, was: [] }).text;
    expect(first).toContain("No version before v4.11.0 to compare with.");
    expect(first).not.toContain("none is");

    const calm = speedReport({
      ...few,
      answer: [row("/tasks", 210)],
      finished: [row("/tasks", 430)],
    }).text;
    expect(calm).toContain("Compared 1 of 1 screens with v4.10.0: none is slower.");
    expect(calm).toContain("Held 1 of 1 to the 300 ms cap: none is over it.");
  });
});
