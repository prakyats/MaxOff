import { expect, test } from "@playwright/test";

import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import {
  CLIENT,
  OWN_CLIENT,
  OWN_PROJECT,
  PROJECT,
  walkClient,
  walkProject,
} from "./calm-clients-items";
import { HOME } from "./role";

/**
 * Closes what `calm-clients-items.walk.ts` made, once the Owner has walked the calm Clients: one run, as
 * `owner` (only the Owner closes a client). Each project is cancelled and its client closed, each with its
 * reason, through the Owner's own session: nothing is deleted.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";
const REASON = "The walk of the calm Clients is done";

test("the walk's own clients are closed", async ({ page }, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  test.skip(ROLE !== "owner", "the Owner closes a client");
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);
  for (const [name, its] of [
    [CLIENT, PROJECT],
    [OWN_CLIENT, OWN_PROJECT],
  ] as const) {
    const client = await walkClient(api, name);
    if (!client) continue;
    const project = await walkProject(api, client, its);
    if (project) {
      const [row] = await api<{ state: string }[]>(`projects?id=eq.${project}&select=state`);
      if (row?.state === "open" || row?.state === "in_progress")
        await api("rpc/project_cancel", { project_id: project, reason: REASON });
    }
    await api("rpc/client_close", { client_id: client, reason: REASON });
    expect(await walkClient(api, name)).toBeUndefined();
  }
});
