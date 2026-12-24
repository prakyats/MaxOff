import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { captureException, flushCaptured } from "@/core/observability/capture";

import { action, toAppError } from "./action";
import { AppError } from "./app-error";
import { ERROR_MESSAGES, isErrorCode } from "./codes";
import { mapPostgresError } from "./postgres";
import { noteRefusal, onRefusal } from "./refusals";
import { fail, ok } from "./result";

vi.mock("next/navigation", () => ({
  // Mirrors Next: rethrows only its own control-flow errors.
  unstable_rethrow: (error: unknown) => {
    if (error instanceof Error && error.message === "NEXT_REDIRECT") throw error;
  },
}));

vi.mock("@/core/observability/capture", () => ({
  captureException: vi.fn(() => "evt-1"),
  flushCaptured: vi.fn(async () => {}),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("codes", () => {
  it("recognises only the fixed codes", () => {
    expect(isErrorCode("INVALID_STATE")).toBe(true);
    expect(isErrorCode("invalid_state")).toBe(false);
    expect(isErrorCode(42)).toBe(false);
  });
});

describe("AppError", () => {
  it("defaults the message from the code", () => {
    const error = new AppError("FORBIDDEN");
    expect(error.message).toBe(ERROR_MESSAGES.FORBIDDEN);
    expect(error.name).toBe("AppError");
    expect(error.fieldErrors).toBeUndefined();
  });

  it("keeps a custom message, field errors and cause", () => {
    const cause = new Error("db down");
    const error = new AppError("VALIDATION", "Bad input", {
      fieldErrors: { name: ["Required"] },
      cause,
    });
    expect(error.message).toBe("Bad input");
    expect(error.fieldErrors).toEqual({ name: ["Required"] });
    expect(error.cause).toBe(cause);
  });
});

describe("Result", () => {
  it("builds ok and fail values", () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 });
    expect(fail("NOT_FOUND")).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: ERROR_MESSAGES.NOT_FOUND },
    });
    expect(fail("VALIDATION", "Nope", { a: ["x"] })).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "Nope", fieldErrors: { a: ["x"] } },
    });
  });
});

describe("mapPostgresError", () => {
  it("maps app.fail() output: message is the code, detail is the text", () => {
    const error = mapPostgresError({
      code: "P0001",
      message: "INVALID_STATE",
      details: "This task is already completed",
    });
    expect(error.code).toBe("INVALID_STATE");
    expect(error.message).toBe("This task is already completed");
  });

  it("falls back to the default message when app.fail() had no detail", () => {
    const error = mapPostgresError({ code: "P0001", message: "REASON_REQUIRED", details: null });
    expect(error.code).toBe("REASON_REQUIRED");
    expect(error.message).toBe(ERROR_MESSAGES.REASON_REQUIRED);
  });

  it("treats a P0001 with an unknown message as an internal bug", () => {
    const error = mapPostgresError({ code: "P0001", message: "something broke: secret table" });
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe(ERROR_MESSAGES.INTERNAL);
  });

  it("maps SQLSTATE and PostgREST codes without leaking database text", () => {
    expect(mapPostgresError({ code: "42501", message: "permission denied for table x" }).code).toBe(
      "FORBIDDEN",
    );
    expect(mapPostgresError({ code: "PGRST116", message: "0 rows" }).code).toBe("NOT_FOUND");
    expect(mapPostgresError({ code: "PGRST301", message: "JWT expired" }).code).toBe(
      "UNAUTHENTICATED",
    );
    // PGRST303 (an expired access token) is "still signed in, try again", not "sign in" (6.6).
    const expired = mapPostgresError({ code: "PGRST303", message: "JWT expired" });
    expect(expired.code).toBe("UNAUTHENTICATED");
    expect(expired.message).toBe(
      "Can't reach the server. You're still signed in. Try again in a moment.",
    );
    // Any other refused claim under PGRST303 keeps the plain "sign in" mapping it had before 6.6.
    const notYetValid = mapPostgresError({ code: "PGRST303", message: "JWT not yet valid" });
    expect(notYetValid.code).toBe("UNAUTHENTICATED");
    expect(notYetValid.message).toBe("Please sign in to continue.");
    expect(mapPostgresError({ code: "23514", message: "violates check" }).code).toBe("VALIDATION");
    expect(mapPostgresError({ code: "40001", message: "could not serialize" }).code).toBe(
      "CONFLICT",
    );

    const unique = mapPostgresError({
      code: "23505",
      message: 'duplicate key "members_email_key"',
    });
    expect(unique.code).toBe("CONFLICT");
    expect(unique.message).not.toContain("members_email_key");
  });

  it("says a character can't be saved, whichever layer refused it (v7.5)", () => {
    // The two answers a real request gets: half of a character stops at the API, a zero in Postgres.
    for (const [code, message] of [
      ["PGRST102", "Empty or invalid json"],
      ["22P05", "unsupported Unicode escape sequence"],
    ] as const) {
      const error = mapPostgresError({ code, message });
      expect(error.code).toBe("VALIDATION");
      expect(error.message).toBe(
        "There's a character here that can't be saved. Remove it and try again.",
      );
    }
  });

  it("keeps any other request the API can't read a bug of ours, never the person's text", () => {
    for (const message of ["All object keys must match", "Unexpected body"]) {
      expect(mapPostgresError({ code: "PGRST102", message }).code).toBe("INTERNAL");
    }
  });

  it("maps unknown codes to INTERNAL", () => {
    expect(mapPostgresError({ code: "XX000", message: "internal" }).code).toBe("INTERNAL");
  });
});

describe("toAppError", () => {
  it("passes AppError through", () => {
    const error = new AppError("CONFLICT");
    expect(toAppError(error)).toBe(error);
  });

  it("turns a ZodError into VALIDATION with field errors", () => {
    const schema = z.object({ name: z.string().min(1), age: z.number().int() });
    const parsed = schema.safeParse({ name: "", age: 1.5 });
    if (parsed.success) throw new Error("expected a failure");
    const error = toAppError(parsed.error);
    expect(error.code).toBe("VALIDATION");
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(["age", "name"]);
  });

  it("wraps anything else as INTERNAL with the cause kept", () => {
    const cause = new TypeError("boom");
    const error = toAppError(cause);
    expect(error.code).toBe("INTERNAL");
    expect(error.cause).toBe(cause);
  });
});

describe("action", () => {
  it("returns the wrapped function's Result", async () => {
    const add = action(async (a: number, b: number) => ok(a + b));
    await expect(add(2, 3)).resolves.toEqual({ ok: true, data: 5 });
  });

  it("converts thrown AppError and Postgres errors into failures", async () => {
    const forbidden = action(async () => {
      throw new AppError("FORBIDDEN");
    });
    await expect(forbidden()).resolves.toEqual({
      ok: false,
      error: { code: "FORBIDDEN", message: ERROR_MESSAGES.FORBIDDEN },
    });

    const stale = action(async () => {
      throw { code: "P0001", message: "INVALID_STATE", details: "Already approved" };
    });
    await expect(stale()).resolves.toEqual({
      ok: false,
      error: { code: "INVALID_STATE", message: "Already approved" },
    });
  });

  it("reports unexpected errors to Sentry, logs only the code + event id, returns INTERNAL", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = Object.assign(new Error("db exploded"), {
      details: "Failing row contains (1, 12000, owner@pixora.example)",
    });
    const broken = action(async () => {
      throw cause;
    });
    const result = await broken();
    expect(result).toEqual({
      ok: false,
      error: { code: "INTERNAL", message: ERROR_MESSAGES.INTERNAL },
    });
    expect(captureException).toHaveBeenCalledExactlyOnceWith(cause);
    // Outside `development` the raw cause never reaches the console (Workers Logs).
    expect(log).toHaveBeenCalledExactlyOnceWith("[action] INTERNAL (sentry event evt-1)");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Failing row");
  });

  it("names the failing step and the Postgres code, never the message, and sends before answering", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = Object.assign(
      new Error("upload_drive_seen: permission denied for owner@pixora.example"),
      { code: "42501" },
    );
    await action(async () => {
      throw new AppError("INTERNAL", undefined, { cause });
    })();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "[action] INTERNAL (sentry event evt-1) [step upload_drive_seen, pg 42501]",
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("pixora");
    expect(flushCaptured).toHaveBeenCalledOnce();
  });

  it("does not report expected failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const forbidden = action(async () => {
      throw new AppError("FORBIDDEN");
    });
    await forbidden();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("re-throws Next.js control-flow errors", async () => {
    const redirecting = action(async () => {
      throw new Error("NEXT_REDIRECT");
    });
    await expect(redirecting()).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("the database timeout (v7.0 unit 2)", () => {
  it("is INTERNAL and says it may have been saved, never the generic message", async () => {
    const { toAppError } = await import("./action");
    const { DB_TIMEOUT_MARKER, DB_TIMEOUT_MESSAGE } = await import("./db-timeout");
    const error = toAppError({
      message: `TimeoutError: ${DB_TIMEOUT_MARKER}`,
      code: "",
      details: "",
      hint: "",
    });
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe(DB_TIMEOUT_MESSAGE);
    // It may have landed: a bare "Try again" would have a create made twice.
    expect(DB_TIMEOUT_MESSAGE).toMatch(/may or may not have been saved\. Check before/);
  });
});

describe("refusals (v7.5 Q6)", () => {
  afterEach(() => onRefusal(async () => undefined));

  it("an action that ends FORBIDDEN counts one refusal, from its own check or the database's", async () => {
    const record = vi.fn(async () => undefined);
    onRefusal(record);
    await action(async () => {
      throw new AppError("FORBIDDEN");
    })();
    expect(record).toHaveBeenCalledTimes(1);
    // A transition function's refusal (app.fail('FORBIDDEN')) arrives as a Postgres error.
    await action(async () => {
      throw { code: "P0001", message: "FORBIDDEN", details: "Not yours" };
    })();
    expect(record).toHaveBeenCalledTimes(2);
  });

  it("nothing else is a refusal: other failures and successes count nothing", async () => {
    const record = vi.fn(async () => undefined);
    onRefusal(record);
    for (const code of ["UNAUTHENTICATED", "NOT_FOUND", "VALIDATION", "CONFLICT"] as const) {
      await action(async () => {
        throw new AppError(code);
      })();
    }
    await action(async () => ok(1))();
    expect(record).not.toHaveBeenCalled();
  });

  it("a failed count never changes the answer", async () => {
    onRefusal(async () => {
      throw new Error("database away");
    });
    await expect(noteRefusal()).resolves.toBeUndefined();
    await expect(
      action(async () => {
        throw new AppError("FORBIDDEN");
      })(),
    ).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});
