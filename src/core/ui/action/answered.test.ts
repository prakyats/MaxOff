import { afterEach, describe, expect, it, vi } from "vitest";

import { SIGNED_OUT_ANSWER, SIGNED_OUT_MESSAGE } from "@/core/auth/signed-out";
import { ERROR_MESSAGES } from "@/core/errors/codes";
import { ok } from "@/core/errors/result";
import { appNotice } from "@/core/ui/connection/app-updated";

import { answered } from "./answered";
import { NETWORK_ERROR_CREATE_MESSAGE, NETWORK_ERROR_MESSAGE } from "./network-error";
import { APP_UPDATED_MESSAGE } from "./stale-deploy";

const reported = vi.hoisted(() => vi.fn());
vi.mock("@/core/observability/client", () => ({ captureException: reported }));

describe("answered (v7.0)", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => {
    reported.mockClear();
    logged.mockClear();
  });

  const refused = (message: string) => ({ ok: false, error: { code: "INTERNAL", message } });
  /** Known to have run nothing: no form says of it that it may be saved. */
  const notRun = (message: string) => ({
    ok: false,
    error: { code: "INTERNAL", message, notRun: true },
  });

  it("gives the action's own answer", async () => {
    await expect(answered(async () => ok(3))).resolves.toEqual({ ok: true, data: 3 });
  });

  it("turns no answer into a refusal that says so; a create says it may have been saved", async () => {
    const lost = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(answered(lost)).resolves.toEqual(refused(NETWORK_ERROR_MESSAGE));
    await expect(answered(lost, NETWORK_ERROR_CREATE_MESSAGE)).resolves.toEqual(
      refused(NETWORK_ERROR_CREATE_MESSAGE),
    );
    expect(reported).not.toHaveBeenCalled();
  });

  it("says so when the session has ended", async () => {
    await expect(answered(() => Promise.reject(new Error(SIGNED_OUT_ANSWER)))).resolves.toEqual(
      notRun(SIGNED_OUT_MESSAGE),
    );
    expect(reported).not.toHaveBeenCalled();
  });

  it("reports a fault of our own, and still answers", async () => {
    const fault = new Error("Cannot read properties of undefined");
    await expect(answered(() => Promise.reject(fault))).resolves.toEqual(
      refused(ERROR_MESSAGES.INTERNAL),
    );
    // Thrown before the call returned a promise: the same.
    await expect(
      answered(() => {
        throw fault;
      }),
    ).resolves.toEqual(refused(ERROR_MESSAGES.INTERNAL));
    expect(reported.mock.calls).toEqual([[fault], [fault]]);
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("leaves an action's own redirect to Next", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/today;303;",
    });
    await expect(answered(() => Promise.reject(redirect))).rejects.toBe(redirect);
    expect(reported).not.toHaveBeenCalled();
  });

  // Last: "MaxOff was updated" stays said until a reload.
  it("in a tab from before an update says so, there and in the notice", async () => {
    await expect(
      answered(() => Promise.reject(new Error('Server Action "x" was not found on the server.'))),
    ).resolves.toEqual(notRun(APP_UPDATED_MESSAGE));
    expect(appNotice()).toBe("updated");
    expect(reported).not.toHaveBeenCalled();
  });
});
