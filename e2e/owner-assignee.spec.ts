import { type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  animationsSettled,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
  phoneLooks,
} from "./helpers";
import { todayIST } from "../src/core/time";

/**
 * v3.0.1, the Owner as a client's assignee (owner decision 2026-11-30, #89 7275905224): every
 * picker that names who runs a client offers the Owner, "‹Name› (Owner)", to the Owner alone. He
 * chooses himself, the client activates, and he is never told about his own move; his client's page
 * says "You run it" and it sits under "Yours" in the list's filter. An Admin never sees him as a
 * choice, nor his client. The menu reads "Choose who runs it" / "Change who runs it". On a phone
 * every row offered is a 44 px target (ARCHITECTURE §14.1).
 */
const nameOf = (info: TestInfo, what: string) => `Test Client ${what} (${info.project.name})`;

async function ownerName(): Promise<string> {
  const [row] = await serviceSelect<{ full_name: string }>(
    `members?email=eq.${encodeURIComponent(USERS.owner.email)}&select=full_name`,
  );
  expect(row?.full_name).toBeTruthy();
  return row!.full_name;
}

/** A client made through the service role (a fixture): a draft, run by `runner` if given. */
async function seedClient(name: string, runner?: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: runner ? await memberIdOf(runner) : null,
  });
  return row.id;
}

const menu = (page: Page, name: string) =>
  page.getByRole("button", { name: `Actions for ${name}`, exact: true });

/**
 * A 44 px target (ARCHITECTURE §14.1), measured at rest: the menu or sheet that holds it slides
 * in, and a box read mid-slide carries the fractional offset (43.99994 px on mobile-lg, 2 Dec
 * 2026; its layout height is exactly 44).
 */
async function expectTapTarget(page: Page, target: ReturnType<Page["getByRole"]>): Promise<void> {
  await animationsSettled(page);
  const box = await target.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
}

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("chooses himself to run a client, activates it, and is told nothing", async ({
    page,
    isMobile,
  }, info) => {
    const name = nameOf(info, "Owner runs");
    const id = await seedClient(name);
    const me = await ownerName();
    const ownerId = await memberIdOf(USERS.owner.email);

    await page.goto(`/clients/${id}`);
    await expect(pageHeader(page)).toContainText(name);
    await hydrated(page);
    await menu(page, name).click();
    // Nobody runs it yet: Activate waits, "Choose who runs it" is offered.
    await expect(page.getByRole("menuitem", { name: "Activate" })).toHaveCount(0);
    const choose = page.getByRole("menuitem", { name: "Choose who runs it" });
    if (isMobile) await expectTapTarget(page, choose);
    await choose.click();
    const dialog = page.getByRole("alertdialog", { name: `Choose who runs ${name}` });
    await dialog.getByRole("combobox").click();
    const mine = page.getByRole("option", { name: `${me} (Owner)`, exact: true });
    await expect(mine).toBeVisible();
    // The Owner is offered first, before every Admin.
    await expect(page.getByRole("option").first()).toHaveText(`${me} (Owner)`);
    if (isMobile) await expectTapTarget(page, mine);
    await mine.click();
    const confirm = dialog.getByRole("button", { name: `Run ${name} yourself` });
    if (isMobile) await expectTapTarget(page, confirm);
    await confirm.click();
    await expect(page.getByText(`You run ${name} now`)).toBeVisible();
    // The page's own line under the name (the calm Clients).
    await expect(
      page.locator('[data-slot="client-header-runner"]').filter({ visible: true }),
    ).toHaveText("You run it");

    // He runs it, so it activates.
    await menu(page, name).click();
    await expect(page.getByRole("menuitem", { name: "Change who runs it" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Activate" }).click();
    await phoneLooks(page);
    await page.getByRole("button", { name: `Activate ${name}` }).click();
    await expect(page.locator('[data-slot="client-state-banner"]')).toHaveCount(0);

    const [client] = await serviceSelect<{ state: string; admin_id: string }>(
      `clients?id=eq.${id}&select=state,admin_id`,
    );
    expect(client).toEqual({ state: "active", admin_id: ownerId });
    // No "You now run" to himself: the actor is never told.
    const told = await serviceSelect<{ id: string }>(
      `notifications?recipient_id=eq.${ownerId}&entity_id=eq.${id}&select=id`,
    );
    expect(told).toHaveLength(0);

    // The list: the filter's "Yours" finds his client, and only a client's name is on its row.
    await page.goto("/clients");
    await hydrated(page);
    await page.locator('[data-slot="data-search"] input').fill(name);
    await page.locator('[data-filter="admin"]').click();
    const yours = page.getByRole("option", { name: "Yours", exact: true });
    if (isMobile) await expectTapTarget(page, yours);
    await expect(page.getByRole("option", { name: `${me} (Owner)` })).toHaveCount(0);
    await yours.click();
    await expect(page.locator('[data-slot="client-row"]').filter({ hasText: name })).toBeVisible();
    await removeClientFixture(name);
  });

  test("New client offers him, named (Owner), under Runs this client", async ({
    page,
    isMobile,
  }) => {
    const me = await ownerName();
    await page.goto("/clients");
    await hydrated(page);
    await page.getByRole("button", { name: "New client" }).click();
    const sheet = page.getByRole("dialog", { name: "New client" });
    await sheet.getByLabel("Runs this client").click();
    const mine = page.getByRole("option", { name: `${me} (Owner)`, exact: true });
    await expect(mine).toBeVisible();
    if (isMobile) await expectTapTarget(page, mine);
    await expect(page.getByRole("option", { name: "Local Admin", exact: true })).toBeVisible();
  });

  test("By Admin puts a client he runs in the one Yours card, never a card under his name", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Owner board");
    const me = await ownerName();
    const id = await seedClient(name, USERS.owner.email);
    try {
      await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: id });
      const project = await rpcAs<string>(
        USERS.owner.email,
        USERS.owner.password,
        "project_create",
        {
          client_id: id,
          name: "Board project",
          recurrence: "monthly",
          stages: [],
          items: ["Board deliverable"],
        },
      );
      await serviceUpdate(`project_items?project_id=eq.${project}`, { planned_date: todayIST() });

      await page.goto("/reports/client-work?view=admin");
      await hydrated(page);
      const view = page.locator('[data-slot="client-work-by-admin"]');
      const yours = view.locator('[data-slot="admin-work-card"][aria-label="Your clients"]');
      await expect(yours).toHaveCount(1);
      await expect(yours).toContainText(name);
      await expect(
        view.locator(`[data-slot="admin-work-card"][aria-label="${me}'s clients"]`),
      ).toHaveCount(0);
    } finally {
      await removeClientFixture(name);
    }
  });
});

test.describe("an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("never sees the Owner as a choice, nor a client he runs", async ({ page }, info) => {
    const name = nameOf(info, "Owner only");
    const id = await seedClient(name, USERS.owner.email);
    // One of the Admin's own, so the list (and its filters) is there whatever ran before.
    const own = nameOf(info, "Admin own");
    await seedClient(own, USERS.admin.email);
    const me = await ownerName();

    await page.goto("/clients");
    await hydrated(page);
    await page.getByRole("button", { name: "New client" }).click();
    const sheet = page.getByRole("dialog", { name: "New client" });
    // An Admin's new client is theirs: no picker, so never the Owner.
    await expect(sheet.getByLabel("Runs this client")).toHaveCount(0);
    await expect(page.getByText(`${me} (Owner)`)).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.locator('[data-filter="state"]').click();
    await page.getByRole("option", { name: "All states" }).click();
    const search = page.locator('[data-slot="data-search"] input');
    await search.fill(own);
    await expect(page.getByText(own).filter({ visible: true }).first()).toBeVisible();
    await search.fill(name);
    await expect(page.getByText(name)).toHaveCount(0);
    await page.goto(`/clients/${id}`);
    await expect(page.getByText("Page not found")).toBeVisible();
    await removeClientFixture(name);
    await removeClientFixture(own);
  });
});
