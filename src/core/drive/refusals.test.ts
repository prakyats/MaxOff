import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DriveApiError, DriveAuthError } from "./google";
import { DriveDailyLimitError, openUnlessDailyLimit, uploadRefusal } from "./refusals";

/** The answers as Google gives them (its error guide; the daily limit's as captured by rclone, issue 3857). */
const DAILY = new DriveApiError("User rate limit exceeded.", 403, "userRateLimitExceeded");
const PER_MINUTE = new DriveApiError(
  "User Rate Limit Exceeded. Rate of requests for user exceed configured project quota. You may consider re-evaluating expected per-user traffic to the API.",
  403,
  "userRateLimitExceeded",
);

describe("what a refusal to take a file means", () => {
  it.each([
    ["the per-minute limit, which has the daily limit's reason", PER_MINUTE, "busy"],
    [
      "the per-user limit in the words of Google's guide",
      new DriveApiError("User Rate Limit Exceeded", 403, "userRateLimitExceeded"),
      "busy",
    ],
    [
      "the project's rate",
      new DriveApiError("Rate Limit Exceeded", 403, "rateLimitExceeded"),
      "busy",
    ],
    [
      "too many requests",
      new DriveApiError("Rate Limit Exceeded", 429, "rateLimitExceeded"),
      "busy",
    ],
    ["an outage", new DriveApiError("Backend Error", 503), "busy"],
    ["a rate limit with no reason", new DriveApiError("Rate Limit Exceeded", 403), "busy"],
    [
      "a full Drive",
      new DriveApiError(
        "The user's Drive storage quota has been exceeded.",
        403,
        "storageQuotaExceeded",
      ),
      "full",
    ],
    [
      "a full Drive with no reason",
      new DriveApiError("The user's Drive storage quota has been exceeded.", 403),
      "full",
    ],
    [
      "words that name the daily limit",
      new DriveApiError("The user has exceeded their daily upload limit.", 403),
      "daily_limit",
    ],
    ["its own error", new DriveDailyLimitError(DAILY), "daily_limit"],
    [
      "no permission",
      new DriveApiError(
        "The user does not have sufficient permissions.",
        403,
        "insufficientFilePermissions",
      ),
      "other",
    ],
    ["a bad request", new DriveApiError("Invalid Value", 400, "invalid"), "other"],
  ] as const)("%s", (_, error, refusal) => {
    expect(uploadRefusal(error)).toBe(refusal);
  });
});

describe("the daily limit is asked about once more before it is believed", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function open(answers: (Error | string)[]) {
    const call = vi.fn(async () => {
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return next;
    });
    const settled = openUnlessDailyLimit(call).then(
      (value) => ({ value, calls: call.mock.calls.length }),
      (error: unknown) => ({ error, calls: call.mock.calls.length }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    return settled;
  }

  it("refused twice: the daily limit", async () => {
    const answer = await open([DAILY, DAILY]);
    expect(answer).toMatchObject({
      calls: 2,
      error: { name: "DriveDailyLimitError", status: 403 },
    });
  });

  it("a burst that has passed: the file goes on", async () => {
    expect(await open([DAILY, "session"])).toEqual({ value: "session", calls: 2 });
  });

  it("refused the second time for something else: that is the answer", async () => {
    const outage = new DriveApiError("Backend Error", 500);
    expect(await open([DAILY, outage])).toEqual({ error: outage, calls: 2 });
  });

  it.each([
    ["the per-minute limit", PER_MINUTE],
    [
      "the per-user limit in the words of Google's guide",
      new DriveApiError("User Rate Limit Exceeded", 403, "userRateLimitExceeded"),
    ],
    ["a refused grant", new DriveAuthError("Google refused the access token")],
    ["another error", new Error("fetch failed")],
  ])("%s is never asked twice here", async (_, error) => {
    expect(await open([error, "never"])).toEqual({ error, calls: 1 });
  });

  it("the usual case costs nothing", async () => {
    expect(await open(["session"])).toEqual({ value: "session", calls: 1 });
  });
});
