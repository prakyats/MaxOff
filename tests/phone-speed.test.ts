import { describe, expect, it } from "vitest";

import { SPEED_METRICS } from "../src/core/observability/screen-speed";
import {
  isSlower,
  newestVersions,
  sentryHost,
  speedQueries,
  speedReport,
  speedRows,
} from "../scripts/lib/phone-speed.mjs";

/** The day-after report (`scripts/phone-speed.mjs`): what it asks for, reads and says. */
describe("phone speed report", () => {
  const scope = { org: "pixora", days: 14, how: "tap" };

  it("asks for the two metrics the app sends, warm server, a row a screen and version", () => {
    const names = (["answer", "ready"] as const).map((time) => {
      const queries = speedQueries(time, scope).map(({ path }) => new URL(path, "https://s.io"));
      const [named, filtered] = queries.map(({ searchParams }) => searchParams);
      expect(named!.get("dataset")).toBe("tracemetrics");
      expect(named!.getAll("field").slice(0, 2)).toEqual(["screen", "version"]);
      expect(named!.get("query")).toBe("how:tap server:warm");
      expect(named!.get("environment")).toBe("production");
      return /metric\.name:(\S+)/.exec(filtered!.get("query") ?? "")?.[1];
    });
    expect(names).toEqual([...SPEED_METRICS]);
  });

  it("asks the account's own region", () => {
    expect(sentryHost("https://k@o1.ingest.de.sentry.io/2")).toBe("https://de.sentry.io");
    expect(sentryHost("https://k@o1.ingest.us.sentry.io/2")).toBe("https://us.sentry.io");
    expect(sentryHost("https://k@o1.ingest.sentry.io/2")).toBe("https://sentry.io");
    expect(sentryHost(undefined)).toBe("https://sentry.io");
  });

  it("reads only whole rows", () => {
    const form = { median: "p50(value)", opens: "count(value)" };
    const data = [
      { screen: "/tasks", version: "v4.11.0", "p50(value)": 410.2, "count(value)": 52 },
      { screen: null, version: "v4.11.0", "p50(value)": 1, "count(value)": 1 },
      { screen: "/today", version: "v4.11.0", "p50(value)": null, "count(value)": "x" },
    ];
    expect(speedRows({ data }, form)).toEqual([
      { screen: "/tasks", version: "v4.11.0", median: 410.2, opens: 52 },
    ]);
    expect(speedRows({}, form)).toEqual([]);
  });

  it("knows v4.10.0 comes after v4.9.2, and compares releases only", () => {
    expect(newestVersions(["v4.9.2", "v4.10.0", "staging · 36b4b95", "v4.10.0", "local"])).toEqual([
      "v4.10.0",
      "v4.9.2",
    ]);
  });

  it("calls slower what the release rule calls slower", () => {
    expect(isSlower(560, 450)).toBe(true); // over 100 ms
    expect(isSlower(360, 300)).toBe(true); // 60 ms and 20 %
    expect(isSlower(340, 300)).toBe(false); // under 50 ms
    expect(isSlower(860, 800)).toBe(false); // 60 ms but 7.5 %
    expect(isSlower(300, 400)).toBe(false);
  });

  it("says what is slower and over the cap, and never how often a screen was opened", () => {
    const row = (screen: string, version: string, median: number, opens = 77) => ({
      screen,
      version,
      median,
      opens,
    });
    const report = speedReport({
      answer: [
        row("/tasks", "v4.11.0", 210),
        row("/calendar", "v4.11.0", 340),
        row("/reports/revenue", "v4.11.0", 900, 3),
      ],
      ready: [
        row("/tasks", "v4.11.0", 640),
        row("/tasks", "v4.10.0", 420),
        row("/calendar", "v4.11.0", 500),
        row("/calendar", "v4.10.0", 510),
        row("/reports/revenue", "v4.11.0", 1500, 3),
      ],
    });
    expect(report.slower).toEqual(["/tasks"]);
    expect(report.overCap).toEqual(["/calendar"]);
    expect(report.text).toContain("| /tasks | 210 | 640 | 420 | slower than v4.10.0 |");
    expect(report.text).toContain("| /calendar | 340 | 500 | 510 | over the 300 ms cap |");
    expect(report.text).toContain("| /reports/revenue | few | few | – |  |");
    expect(report.text).not.toMatch(/77|900|1500/);
  });

  it("says so before any release has sent times", () => {
    expect(speedReport({ answer: [], ready: [] }).text).toBe(
      "No times from a released version yet.",
    );
  });
});
