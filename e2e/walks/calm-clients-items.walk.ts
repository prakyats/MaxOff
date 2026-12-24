import { expect, test } from "@playwright/test";

import { addISTDays, todayIST } from "../../src/core/time";
import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import {
  AMOUNT,
  CLIENT,
  CONTACT,
  DONE,
  LATE,
  NO_DATE,
  OWN_CLIENT,
  OWN_ITEMS,
  OWN_PROJECT,
  PROJECT,
  TODAY,
  TOMORROW,
  walkClient,
  walkProject,
} from "./calm-clients-items";
import { HOME } from "./role";

/**
 * Makes what the Owner's walk of the calm Clients needs on staging, through each member's own session, so the
 * app's own rules decide: first as `admin` (the client, its contact, a monthly project with its deliverables),
 * then as `owner` (the project's made-up amount, and a client the Owner runs). What is there already is left as it is, but the dates are
 * set again from the day of the run.
 */
const ROLE = process.env.WALK_ROLE ?? "owner";

test.skip(({ isMobile }) => isMobile, "made once, at the laptop width");
test.skip(() => ROLE === "staff", "the Crew never see clients");

test("what the walk needs is there", async ({ page }) => {
  await page.goto(HOME);
  await hydrated(page);
  const api = await asMember(page);

  if (ROLE === "owner") {
    const client = await walkClient(api);
    const project = client && (await walkProject(api, client));
    expect(project, "run this as admin first").toBeTruthy();
    await api("rpc/billing_set_project", {
      project_id: project,
      amount: AMOUNT,
      set_amount: true,
      category: null,
    });
    const [me] = await api<{ id: string; org_id: string }[]>(
      "members?role=eq.owner&select=id,org_id",
    );
    let own = await walkClient(api, OWN_CLIENT);
    if (!own) {
      await api("clients", { org_id: me?.org_id, name: OWN_CLIENT, admin_id: me?.id });
      own = await walkClient(api, OWN_CLIENT);
      await api("rpc/client_activate", { client_id: own });
    }
    if (!(await walkProject(api, own!, OWN_PROJECT)))
      await api("rpc/project_create", {
        client_id: own,
        name: OWN_PROJECT,
        recurrence: "monthly",
        stages: ["Write", "Design"],
        items: OWN_ITEMS,
      });
    return;
  }

  const client =
    (await walkClient(api)) ??
    (await api<string>("rpc/client_create", {
      details: { name: CLIENT, city: "Pune", requirements: "Four short reels a month." },
    }));
  const contacts = await api<unknown[]>(`client_contacts?client_id=eq.${client}&select=id`);
  if (contacts.length === 0)
    await api("client_contacts", {
      client_id: client,
      name: CONTACT,
      designation: "Marketing",
      phone: "+919000000000",
      is_primary: true,
    });
  const project =
    (await walkProject(api, client)) ??
    (await api<string>("rpc/project_create_grouped", {
      client_id: client,
      name: PROJECT,
      recurrence: "monthly",
      stage_groups: [
        { label: "Before", stages: ["Script", "Shoot"] },
        { label: "Edit", stages: ["Rough cut", "Final"] },
      ],
      deliverables: [LATE, TODAY, TOMORROW, NO_DATE, DONE].map((title) => ({
        title,
        stage_groups: null,
      })),
    }));

  const items = await api<{ id: string; title: string; state: string }[]>(
    `project_items?project_id=eq.${project}&select=id,title,state`,
  );
  const item = (title: string) => items.find((row) => row.title === title)!;
  expect(items.map((row) => row.title)).toEqual(expect.arrayContaining([LATE, TODAY, DONE]));
  for (const [title, days] of [
    [LATE, -2],
    [TODAY, 0],
    [TOMORROW, 1],
    [DONE, -1],
  ] as const) {
    if (item(title).state === "open")
      await api("rpc/items_set_planned_date", {
        item_ids: [item(title).id],
        planned_date: addISTDays(todayIST(), days),
      });
  }
  if (item(DONE).state === "open") {
    const stages = await api<{ id: string }[]>(
      `project_item_stage_list?item_id=eq.${item(DONE).id}&archived_at=is.null&select=id&order=position`,
    );
    for (const { id } of stages) await api("rpc/item_stage_tick", { stage_id: id, done: true });
    await api("rpc/item_mark_done", { item_id: item(DONE).id });
  }
});
