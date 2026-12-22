import { describe, expect, it } from "vitest";

import {
  LONGEST_OPEN_MS,
  openFromMove,
  openFromPageLoad,
  scrubMetric,
  serverStart,
  SHARED_SCREENS,
  isAnswerTo,
  sinceTap,
  speedMetrics,
  timedScreen,
} from "./screen-speed";

const ID = "3f1c2a9e-1b2c-4d3e-8f90-123456789abc";
const OTHER = "0F1C2A9E-1B2C-4D3E-8F90-123456789ABC";

describe("timedScreen", () => {
  it("names the screen, never the record, nor what was searched or opened on it", () => {
    expect(timedScreen(`/tasks/${ID}`)).toBe("/tasks/:id");
    expect(timedScreen(`/clients/${ID}/projects/${OTHER}`)).toBe("/clients/:id/projects/:id");
    expect(timedScreen("/today")).toBe("/today");
    expect(timedScreen(`/tasks?q=Asha%20Rao&client=${ID}#top`)).toBe("/tasks");
  });

  it("times no screen that only the Owner opens: its name would say who it was", () => {
    for (const path of [
      "/reports/revenue",
      "/reports/end-of-day/2026-12-21",
      `/people/${ID}/month`,
      "/settings/company",
      "/today/people",
    ]) {
      expect(timedScreen(path), path).toBeNull();
    }
    // `tests/phone-speed.test.ts` holds the list to the pages and their permissions.
    expect(SHARED_SCREENS).toContain("/reports");
  });

  it("times nothing it does not know, so no typed or shared text can be named", () => {
    for (const path of ["/clients/Aurora%20Dental", "/tasks/42", "/login", "/", "/upload/AbC"]) {
      expect(timedScreen(path), path).toBeNull();
    }
  });
});

describe("openFromMove", () => {
  // The bar went once the content was in: a screen whose loading screen it knows.
  const move = { tappedAt: 10_000, finishedAt: 10_420 };
  const record = { startTime: 10_004.5, responseStart: 10_180, responseEnd: 10_390 };

  it("times a tap to the first byte, and to the later of the last byte and the bar", () => {
    expect(openFromMove(move, record)).toEqual({ how: "tap", answer: 180, finished: 420 });
  });

  it("times the whole answer when the bar went at the outline, before the answer or during it", () => {
    const streamed = { ...record, responseEnd: 11_500 };
    // The outline was on the phone already, and it came with the answer's first part: the person
    // waited the same, so the time is the same.
    for (const finishedAt of [10_060, 10_210]) {
      expect(openFromMove({ ...move, finishedAt }, streamed)).toEqual({
        how: "tap",
        answer: 180,
        finished: 1_500,
      });
    }
  });

  it("leaves out a record that is not whole, and a time no screen takes", () => {
    expect(openFromMove(move, { ...record, responseStart: 0 })).toBeNull();
    const slept = { ...move, finishedAt: 10_000 + LONGEST_OPEN_MS + 1 };
    expect(openFromMove(slept, record)).toBeNull();
  });
});

describe("sinceTap", () => {
  it("allows for a tap's time being whole milliseconds and the record's not", () => {
    expect(sinceTap(10_004.5, 10_000)).toBe(true);
    expect(sinceTap(9_999.2, 10_000)).toBe(true);
    expect(sinceTap(9_000, 10_000)).toBe(false);
  });
});

describe("isAnswerTo", () => {
  const record = (startTime: number) => ({ startTime, responseStart: 9_000, responseEnd: 9_100 });

  it("knows a request by when it began, a phone's delay in sending it allowed for", () => {
    expect(isAnswerTo(record(5_000.4), 5_001)).toBe(true);
    expect(isAnswerTo(record(5_080), 5_000)).toBe(true);
    // The same address asked for a quarter of a second before, and by a later visit.
    expect(isAnswerTo(record(4_750), 5_000)).toBe(false);
    expect(isAnswerTo(record(6_000), 5_000)).toBe(false);
  });
});

describe("openFromPageLoad", () => {
  it("times the app's own opening to the first byte and to the whole page", () => {
    expect(openFromPageLoad({ responseStart: 240, domInteractive: 700 }, false)).toEqual({
      how: "launch",
      answer: 240,
      finished: 700,
    });
  });

  it("counts a page prepared ahead from when it was shown", () => {
    const load = { responseStart: 240, domInteractive: 700, activationStart: 200 };
    expect(openFromPageLoad(load, false)).toEqual({ how: "launch", answer: 40, finished: 500 });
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

  it("tells a server that was only just starting from one that was up", () => {
    expect(serverStart(isolate("n=1 age=3"))).toBe("cold");
    // The app opened: `/` was the first, and the home screen after it waits for the start-up.
    expect(serverStart(isolate("n=2 age=180"))).toBe("cold");
    expect(serverStart(isolate("n=9 age=4999"))).toBe("cold");
    expect(serverStart(isolate("n=2 age=60000"))).toBe("warm");
    expect(serverStart(isolate("n=118 age=90210"))).toBe("warm");
    // Up for a while without a request: the first one still finds the rest asleep.
    expect(serverStart(isolate("n=1 age=60000"))).toBe("cold");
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
    expect(speedMetrics({ how: "tap", answer: 180.4, finished: 419.6 }, labels)).toEqual([
      { name: "screen.first_answer", value: 180, attributes },
      { name: "screen.finished", value: 420, attributes },
    ]);
  });
});

describe("scrubMetric", () => {
  const attributes = { screen: "/tasks/:id", how: "tap", server: "warm", version: "v4.10.0" };

  it("keeps the four labels and the SDK's own, and drops who it was", () => {
    const scrubbed = scrubMetric({
      name: "screen.finished",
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

  it("sends nothing for a screen that is not one of the shared ones", () => {
    const sends = (screen: unknown) =>
      scrubMetric({ name: "screen.finished", attributes: { ...attributes, screen } }) !== null;
    for (const screen of [`/tasks/${ID}`, "/tasks?q=asha", "/reports/revenue", "/", undefined]) {
      expect(sends(screen), String(screen)).toBe(false);
    }
    for (const screen of SHARED_SCREENS) expect(sends(screen), screen).toBe(true);
  });
});
