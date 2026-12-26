/**
 * The last step of the Preview workflow's `drive-copy-check` job, whatever became of the check: a run that was cancelled
 * never reached its own cleaning up. It closes and bins the one folder that run made and nothing else; after a run that
 * did it itself, it makes sure.
 */
import { it } from "vitest";

import { driveCall } from "@/core/drive/google";

import { cleanUp, Said, told } from "./check-clean-up";
import { connect, recall, sure, tell } from "./drive-connection";

it("nothing of the check stays behind", async () => {
  const made = recall();
  if (made === null) return tell("The check made nothing in that Drive.");
  try {
    const { token } = await connect();
    const there = await driveCall<{ name?: string }>(
      fetch,
      token,
      `/files/${encodeURIComponent(made.folder)}?fields=name`,
    ).catch(() => null);
    // No answer: the cleaning up asks again, and says so.
    sure(
      there === null || (there.name ?? "").startsWith("MaxOff check "),
      "That isn't the check's folder.",
    );
    await cleanUp({ fetchImpl: fetch, token }, made);
  } catch (error) {
    throw error instanceof Said
      ? error
      : new Said(told("The check's folder may still be there", error));
  }
  tell("Made sure: the check's folder is in that Drive's trash, and nothing of it is open.");
});
