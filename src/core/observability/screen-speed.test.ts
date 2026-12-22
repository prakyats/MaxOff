import { describe, expect, it } from "vitest";

import {
  LONGEST_OPEN_MS,
  openFromMove,
  openFromPageLoad,
  screenPattern,
  scrubMetric,
  serverStart,
  speedMetrics,
} from "./screen-speed";

const ID = "3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
const OTHER = "0F1C2A9E-1B2C-4D3E-8F90-123456789ABC";

describe("screenPattern", () => {
  it("names the screen, never the record", () => {
    expect(screenPattern(`/tasks/${ID}`)).toBe("/tasks/:id");
    expect(screenPattern(`/clients/${ID}/projects/${OTHER}`)).toBe("/clients/:id/projects/:id");
    expect(screenPattern(`/people/${ID}/month`)).toBe("/people/:id/month");
    expect(screenPattern("/reports/end-of-day/2026-12-21")).toBe("/reports/end-of-day/:date");
    expect(screenPattern("/reports/close/2026-11")).toBe("/reports/close/:month");
    expect(screenPattern("/today")).toBe("/today");
    expect(screenPattern("/")).toBe("/");
  });

  it("drops what was searched, filtered or opened on the screen", () => {
    expect(screenPattern(`/tasks?q=Asha%20Rao&client=${ID}#top`)).toBe("/tasks");
  });

  it("hides every part that is not a route's own word", () => {
    expect(screenPattern("/clients/Aurora%20Dental")).toBe("/clients/:x");
    expect(screenPattern("/x/asha.rao@example.com")).toBe("/x/:x");
    expect(screenPattern("/tasks/42")).toBe("/tasks/:x");
    expect(screenPattern("/auth/confirm/AbC_123")).toBe("/auth/confirm/:x");
  });
});

describe("openFromMove", () => {
  const move = { history: false, tappedAt: 10_000, finishedAt: 10_420 };
  const record = { startTime: 10_004.5, responseStart: 10_180, responseEnd: 10_390 };

  it("times a tap from the tap to the first byte and to the content", () => {
    expect(openFromMove(move, record)).toEqual({ how: "tap", answer: 180, ready: 420 });
    expect(openFromMove({ ...move, history: true }, record)?.how).toBe("back");
  });

  it("allows for a tap's time being whole milliseconds and the record's not", () => {
    expect(openFromMove(move, { ...record, startTime: 9_999.2 })).not.toBeNull();
  });

  it("leaves out a screen that came from the phone's memory", () => {
    // The last request was an earlier move's: nothing was asked this time.
    const earlier = { startTime: 4_000, responseStart: 4_150, responseEnd: 4_300 };
    expect(openFromMove(move, earlier)).toBeNull();
    // A back that showed the screen at once and re-read it after.
    expect(openFromMove({ ...move, history: true, finishedAt: 10_030 }, record)).toBeNull();
  });

  it("times a tap called finished before its answer to the end of the answer, not to that call", () => {
    expect(openFromMove({ ...move, finishedAt: 10_050 }, record)).toEqual({
      how: "tap",
      answer: 180,
      ready: 390,
    });
  });

  it("leaves out a record that is not whole, and a time no screen takes", () => {
    expect(openFromMove(move, { ...record, responseStart: 0 })).toBeNull();
    const slept = { ...move, finishedAt: 10_000 + LONGEST_OPEN_MS + 1 };
    expect(openFromMove(slept, record)).toBeNull();
  });
});

describe("openFromPageLoad", () => {
  it("times the app's own opening to the first byte and to the whole page", () => {
    expect(openFromPageLoad({ responseStart: 240, domInteractive: 700 }, false)).toEqual({
      how: "launch",
      answer: 240,
      ready: 700,
    });
  });

  it("counts a page prepared ahead from when it was shown", () => {
    const load = { responseStart: 240, domInteractive: 700, activationStart: 200 };
    expect(openFromPageLoad(load, false)).toEqual({ how: "launch", answer: 40, ready: 500 });
  });

  it("is not one when the app was in the background, or the record is not complete", () => {
    expect(openFromPageLoad({ responseStart: 240, domInteractive: 700 }, true)).toBeNull();
    expect(openFromPageLoad({ responseStart: 0, domInteractive: 700 }, false)).toBeNull();
    expect(openFromPageLoad({ responseStart: 240, domInteractive: 0 }, false)).toBeNull();
  });
});

describe("serverStart", () => {
  const isolate = (description: string) => [
    { name: "claims", description: "" },
    { name: "isolate", description },
  ];

  it("tells the request that started the server from every later one", () => {
    expect(serverStart(isolate("n=1 age=3"))).toBe("cold");
    expect(serverStart(isolate("n=2 age=40"))).toBe("warm");
    expect(serverStart(isolate("n=118 age=90210"))).toBe("warm");
  });

  it("says so when the answer does not tell", () => {
    expect(serverStart([])).toBe("unknown");
    expect(serverStart(undefined)).toBe("unknown");
    expect(serverStart(isolate("age=3"))).toBe("unknown");
  });
});

describe("speedMetrics", () => {
  it("makes the two times of one opening, in whole milliseconds", () => {
    const labels = { screen: "/tasks", server: "warm", version: "v4.10.0" } as const;
    const attributes = { ...labels, how: "tap" };
    expect(speedMetrics({ how: "tap", answer: 180.4, ready: 419.6 }, labels)).toEqual([
      { name: "screen.first_answer", value: 180, attributes },
      { name: "screen.ready", value: 420, attributes },
    ]);
  });
});

describe("scrubMetric", () => {
  const attributes = { screen: "/tasks/:id", how: "tap", server: "warm", version: "v4.10.0" };

  it("keeps the four labels and the SDK's own, and drops who it was", () => {
    const scrubbed = scrubMetric({
      name: "screen.ready",
      attributes: {
        ...attributes,
        "user.id": ID,
        "user.email": "asha.rao@example.com",
        "user.name": "Asha Rao",
        role: "owner",
        "sentry.release": "abc",
      },
    });
    expect(scrubbed?.attributes).toEqual({ ...attributes, "sentry.release": "abc" });
  });

  it("sends no other metric, whoever makes one", () => {
    expect(scrubMetric({ name: "http.client.duration", attributes })).toBeNull();
  });

  it("sends nothing for a screen that is not a pattern", () => {
    for (const screen of [
      `/tasks/${ID}`,
      "/tasks?q=asha",
      "/clients/Aurora Dental",
      "/tasks/",
      "tasks",
      "",
      undefined,
    ]) {
      expect(
        scrubMetric({ name: "screen.ready", attributes: { ...attributes, screen } }),
      ).toBeNull();
    }
    for (const screen of [
      "/",
      "/today",
      "/reports/end-of-day/:date",
      "/clients/:id/projects/:id",
    ]) {
      expect(
        scrubMetric({ name: "screen.ready", attributes: { ...attributes, screen } }),
      ).not.toBeNull();
    }
  });
});
