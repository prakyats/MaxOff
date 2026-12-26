import { type Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  hydrated,
  memberIdOf,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  type SessionRole,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * The frame of a person's page, a client's page and Attendance no longer waits to learn who is signed in (24 Dec
 * 2026, ARCHITECTURE §14.1): what differs by role is chosen by the shell, and every page and part in it
 * decides for itself. So, for each role: a page that isn't theirs still ends on No access (or on their own
 * screen), nothing about the person or the client is in what the server sent, and a part that isn't theirs
 * is not on the page. Laptop only: who may see what is the same on a phone.
 */
test.skip(({ isMobile }) => Boolean(isMobile), "who may see what does not change with the width");
test.describe.configure({ mode: "serial" });

const CLIENT = "Frames 7731 client";
const MINE = "Frames 7731 own client";
let staff = "";
let staffName = "";
let client = "";
let mine = "";

test.beforeAll(async () => {
  await removeClientFixture(CLIENT);
  await removeClientFixture(MINE);
  staff = await memberIdOf(USERS.staff.email);
  staffName = await nameOf(staff);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const insert = async (name: string, admin: string) => {
    const row = await serviceInsert<{ id: string }>("clients", {
      org_id: org!.id,
      name,
      admin_id: await memberIdOf(admin),
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: row.id });
    return row.id;
  };
  client = await insert(CLIENT, USERS.owner.email);
  mine = await insert(MINE, USERS.admin.email);
});

test.afterAll(async () => {
  await removeClientFixture(CLIENT);
  await removeClientFixture(MINE);
});

async function nameOf(id: string): Promise<string> {
  const [row] = await serviceSelect<{ full_name: string }>(`members?id=eq.${id}&select=full_name`);
  return row!.full_name;
}

/** What the server sends for an address, before any script: the page, or where it sends you. */
async function sent(page: Page, path: string): Promise<string> {
  const answer = await page.request.get(path, { maxRedirects: 0 });
  return answer.status() >= 300 && answer.status() < 400 ? "" : await answer.text();
}

async function refused(page: Page, path: string, never: string): Promise<void> {
  expect(await sent(page, path), `${path}: nothing of theirs is sent`).not.toContain(never);
  await page.goto(path);
  await expect(page, path).toHaveURL(/\/forbidden(\?|$)/);
  await expect(page.getByText(never)).toHaveCount(0);
}

const as = (role: SessionRole, title: string, run: (page: Page) => Promise<void>) =>
  test.describe(role, () => {
    // A page that sends you elsewhere does so once its frame has been sent, as a document load.
    test.use({ storageState: storageStateFor(role), documentLoads: "allowed" });
    test(title, async ({ page }) => run(page));
  });

as("staff", "the Crew: no person's page and no client's, on any of their tabs", async (page) => {
  const admin = await memberIdOf(USERS.admin.email);
  const name = await nameOf(admin);
  for (const tab of ["", "/leave", "/attendance", "/month"]) {
    await refused(page, `/people/${admin}${tab}`, name);
  }
  for (const tab of ["", "/about"]) await refused(page, `/clients/${client}${tab}`, CLIENT);
});

as("admin", "an Admin: a person's profile, without the Owner's parts and tabs", async (page) => {
  await page.goto(`/people/${staff}`);
  await hydrated(page);
  await expect(page.getByRole("heading", { level: 1, name: staffName })).toBeVisible();
  for (const slot of ["history-open", "person-menu", "person-today", "person-tabs"]) {
    await expect(page.locator(`[data-slot="${slot}"]`), slot).toHaveCount(0);
  }
  for (const slot of ["person-menu", "person-today"]) {
    // The slot itself: the outline's own name for it (`loading-person-today`) is a grey box.
    expect(await sent(page, `/people/${staff}`), slot).not.toMatch(new RegExp(`[^-]${slot}`));
  }
  for (const tab of ["/leave", "/attendance", "/month"]) {
    await page.goto(`/people/${staff}${tab}`);
    await expect(page, tab).toHaveURL(/\/forbidden(\?|$)/);
  }
});

as(
  "admin",
  "an Admin: their own client without the Owner's line; another's is not there",
  async (page) => {
    await page.goto(`/clients/${mine}`);
    await hydrated(page);
    await expect(page.getByRole("heading", { level: 1, name: MINE })).toBeVisible();
    await expect(page.locator('[data-slot="client-header-runner"]')).toHaveCount(0);
    expect(await sent(page, `/clients/${mine}`)).not.toContain("client-header-runner");
    for (const tab of ["", "/about"]) {
      const path = `/clients/${client}${tab}`;
      expect(await sent(page, path), path).not.toContain(CLIENT);
      await page.goto(path);
      await expect(page.getByText(CLIENT)).toHaveCount(0);
      await expect(page.locator('[data-slot="client-header-runner"]')).toHaveCount(0);
    }
  },
);

// Every role's outline goes to everybody (`ByRole`), keys and labels too: what the server sends is the proof.
as("admin", "an Admin is sent no word of the Owner's money", async (page) => {
  for (const path of ["/today", "/reports"]) {
    const text = await sent(page, path);
    expect(text, path).not.toMatch(
      /₹ •••|Revenue achieved|[Dd]ecember revenue|>Money<|"Money"|Not priced/,
    );
  }
});

as("staff", "the Crew is sent no topic of the Owner's or an Admin's guide", async (page) => {
  expect(await sent(page, "/me/guide")).not.toMatch(/"(owner|admin)-[a-z]/);
});

as("owner", "the Owner: every part and tab, and no Attendance of their own", async (page) => {
  await page.goto(`/people/${staff}`);
  await hydrated(page);
  for (const slot of ["history-open", "person-menu", "person-today", "person-tabs"]) {
    await expect(page.locator(`[data-slot="${slot}"]:visible`).first(), slot).toBeVisible();
  }
  for (const tab of ["/leave", "/attendance", "/month"]) {
    await page.goto(`/people/${staff}${tab}`);
    await expect(page.getByRole("heading", { level: 1, name: staffName })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${tab}$`));
  }
  await page.goto(`/clients/${client}`);
  await expect(page.locator('[data-slot="client-header-runner"]:visible')).toHaveText("You run it");
  for (const path of ["/leave", "/leave/attendance"]) {
    await page.goto(path);
    await expect(page, path).not.toHaveURL(/\/leave/);
  }
});
