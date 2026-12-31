import { type Page, type TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  animationsSettled,
  expectBackStack,
  expectNoHorizontalScroll,
  hydrated,
  memberIdOf,
  pageHeader,
  removeClientFixture,
  rpcAs,
  runInstalled,
  serviceInsert,
  serviceRest,
  serviceSelect,
  serviceUpdate,
  storageStateFor,
  USERS,
  phoneLooks,
} from "./helpers";
import { addISTDays, todayIST } from "../src/core/time";

/**
 * The client screens (task 3.4, PRODUCT §4.4, kickoff 3 decisions 17-18): the list with its
 * search and filters (the Owner's opens on Active), "New client", About's details, contacts, brand
 * and the Owner's notes through the edit pattern, the Owner's lifecycle and Admin assignment behind ⋯
 * with named confirmations, the state banner, an Admin's scope, Staff kept out, and the back order of
 * every new screen and overlay installed at 375 and 430 px (§14.2). Work, the client's first view, is
 * `client-overview.spec.ts`.
 *
 * Every client is named for its test and project and removed first (`removeClientFixture`), so
 * projects never race and the spec re-runs on a used database.
 */
const nameOf = (info: TestInfo, what: string) => `Test Client ${what} (${info.project.name})`;

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DwHwyBBAMDABbdBP38ONcyAAAAAElFTkSuQmCC",
  "base64",
);

/** A draft client made through the service role (a fixture), optionally run by an Admin. */
async function seedClient(name: string, adminEmail?: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: adminEmail ? await memberIdOf(adminEmail) : null,
  });
  return row.id;
}

async function activateAsOwner(clientId: string): Promise<void> {
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: clientId });
}

/** A part of About (or the contact's own record), by its heading: read first, changed through Edit. */
const record = (page: Page, title: string) =>
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) });
const confirmation = (page: Page) => page.getByRole("alertdialog", { name: "Save these changes?" });
const banner = (page: Page) => page.locator('[data-slot="client-state-banner"]');
const menu = (page: Page, name: string) =>
  page.getByRole("button", { name: `Actions for ${name}`, exact: true });

/** The client's page: Work, or `/about`. */
async function openClient(page: Page, clientId: string, name: string, view = "") {
  await page.goto(`/clients/${clientId}${view}`);
  await expect(pageHeader(page)).toContainText(name);
  await hydrated(page);
}

/** The clients list, at every width, and one client's row in it. */
const clientList = (page: Page) => page.locator('[data-slot="clients"]');
const clientRow = (page: Page, name: string) =>
  page.locator('[data-slot="client-row"]', { hasText: name });

test.describe("the Owner", () => {
  test.use({ storageState: storageStateFor("owner") });

  test("creates a client, which starts as a draft and opens its page", async ({ page }, info) => {
    const name = nameOf(info, "New");
    await removeClientFixture(name);
    await page.goto("/clients");
    await hydrated(page);
    await page.getByRole("button", { name: "New client" }).click();
    const sheet = page.getByRole("dialog", { name: "New client" });
    // The name is the one required detail.
    await sheet.getByRole("button", { name: "Create client" }).click();
    await expect(sheet).toContainText("A client name is required.");
    await sheet.getByLabel("Client name").fill(name);
    await sheet.getByRole("button", { name: "Create client" }).click();

    await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
    await expect(pageHeader(page)).toContainText(name);
    await expect(banner(page)).toContainText("Not active yet");
    // The browser tab names the record (v1.8 pull-in item 5), not "Client".
    await expect(page).toHaveTitle(`${name} · MaxOff`);
    // Back from the new client returns to the list, never to the form (§14.2 e).
    await page.goBack();
    await expect(page).toHaveURL(/\/clients$/);
    await expect(sheet).toBeHidden();
  });

  test("the list opens on Active; search and the state filter find the rest", async ({
    page,
  }, info) => {
    const draft = nameOf(info, "Drafty");
    const active = nameOf(info, "Livewire");
    await seedClient(draft);
    await activateAsOwner(await seedClient(active, USERS.admin.email));

    await page.goto("/clients");
    await hydrated(page);
    const search = page.locator('[data-slot="data-search"] input');
    await search.fill(`(${info.project.name})`);
    const list = clientList(page);
    await expect(list).toContainText(active);
    await expect(list).not.toContainText(draft);
    // Search text never enters the URL (ARCHITECTURE §18.2, phase 3 review).
    await expect(page).not.toHaveURL(/q=/);

    await page.locator('[data-filter="state"]').click();
    await page.getByRole("option", { name: "All states" }).click();
    await expect(list).toContainText(draft);
    await expect(page).toHaveURL(/state=all/);
    await expect(page).not.toHaveURL(/q=/);

    await search.fill("nothing like this at all");
    await expect(page.getByText("No clients match")).toBeVisible();
    // "Show everything" empties the search and widens every filter.
    await page.getByRole("button", { name: "Show everything" }).click();
    await expect(search).toHaveValue("");
    await expect(page.locator('[data-filter="state"]')).toHaveText("All states");
    await expect(page).not.toHaveURL(/q=/);
  });

  test("a laptop's list can be ordered by how many deliverables are open, and each line says it", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "a phone keeps the list's own order");
    const few = nameOf(info, "Order few");
    const many = nameOf(info, "Order many");
    for (const [name, items] of [
      [few, ["One"]],
      [many, ["One", "Two", "Three"]],
    ] as const) {
      const id = await seedClient(name, USERS.owner.email);
      await activateAsOwner(id);
      await rpcAs(USERS.owner.email, USERS.owner.password, "project_create", {
        client_id: id,
        name: "Reels",
        recurrence: "monthly",
        stages: [],
        items,
      });
    }
    await page.goto("/clients");
    await hydrated(page);
    await page.locator('[data-slot="data-search"] input').fill("Order ");
    const rows = clientList(page).locator('[data-slot="client-row"]');
    const byWork = page
      .locator('[data-slot="clients-order"]')
      .getByRole("button", { name: "Deliverables" });
    await byWork.click();
    await expect(rows).toHaveText([
      new RegExp(`Order many.*3 open`),
      new RegExp(`Order few.*1 open`),
    ]);
    await byWork.click();
    await expect(rows).toHaveText([
      new RegExp(`Order few.*1 open`),
      new RegExp(`Order many.*3 open`),
    ]);
    await removeClientFixture(few);
    await removeClientFixture(many);
  });

  test("a paused client with open work is named under the Active list, and a tap shows it (v4.7.2)", async ({
    page,
  }, info) => {
    const paused = nameOf(info, "Paused work");
    const id = await seedClient(paused, USERS.admin.email);
    await activateAsOwner(id);
    await rpcAs(USERS.admin.email, USERS.admin.password, "project_create", {
      client_id: id,
      name: "Monthly posts",
      recurrence: "monthly",
      stages: [],
      items: ["Post", "Reel"],
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_pause", { client_id: id });

    await page.goto("/clients");
    await hydrated(page);
    const search = page.locator('[data-slot="data-search"] input');
    await search.fill(`(${info.project.name})`);
    await expect(clientRow(page, paused)).toHaveCount(0);
    // The Active list says a client it hides still has open work, never out of sight (the
    // Owner's audit, 19 Dec 2026). Other tests' clients may count too, so the number is a pattern.
    const hidden = page.locator('[data-slot="clients-hidden-with-work"]');
    await expect(hidden).toHaveText(/^\+\d+ other clients? with open work \(.*\d+ Paused.*\)$/);
    // On a phone a 44 px target, one line at normal text size. At large system text it wraps: it
    // used to push the page wider than the screen (22 Dec 2026).
    if (info.project.name !== "desktop") {
      expect((await hidden.boundingBox())?.height).toBe(44);
      for (const scale of ["130%", "200%", ""]) {
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, scale);
        await expectNoHorizontalScroll(page);
      }
    }
    await hidden.click();
    await expect(page.locator('[data-filter="state"]')).toHaveText("All states");
    await expect(page).toHaveURL(/state=all/);
    await expect(hidden).toBeHidden();
    // The Owner's row is the name and one fact; a state is said only when it is not Active.
    await expect(clientRow(page, paused)).toContainText(`${paused} · Paused`);
  });

  test("a client whose only open work is undated in an ended cycle reads late, not Nothing due (v4.7.2)", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Leftover");
    const id = await seedClient(name, USERS.admin.email);
    await activateAsOwner(id);
    const projectId = await rpcAs<string>(
      USERS.admin.email,
      USERS.admin.password,
      "project_create",
      {
        client_id: id,
        name: "Monthly posts",
        recurrence: "monthly",
        stages: [],
        items: ["Undated post"],
      },
    );
    // Its cycle ended last month with the item still open and never dated: a forgotten, uncarried
    // leftover, overdue by the Overview's rule (owner decision 19 Dec 2026).
    await serviceUpdate(`project_cycles?project_id=eq.${projectId}`, {
      period_start: addISTDays(todayIST(), -45),
      period_end: addISTDays(todayIST(), -15),
    });
    const [item] = await serviceSelect<{ planned_date: string | null }>(
      `project_items?project_id=eq.${projectId}&select=planned_date`,
    );
    expect(item?.planned_date ?? null).toBeNull();

    await page.goto("/clients");
    await hydrated(page);
    await page.locator('[data-slot="data-search"] input').fill(name);
    const row = clientRow(page, name);
    await expect(row).toContainText("1 late");
    await expect(row).not.toContainText("Nothing due");
  });

  test("edits the details through the edit pattern, naming each change", async ({ page }, info) => {
    const name = nameOf(info, "Details");
    const id = await seedClient(name);
    await openClient(page, id, name, "/about");
    const details = record(page, "Details");
    await expect(details.getByRole("textbox")).toHaveCount(0);

    await details.locator('[data-slot="edit-record"]').click();
    await page.getByLabel("GSTIN").fill("12345");
    await page.getByLabel("Website").fill("http://sharma.example");
    await details.locator('[data-slot="save-record"]').click();
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    // Refused under their fields (kickoff 3 decision 5), still in edit mode.
    await expect(details).toContainText("A GSTIN is 15 characters");
    await expect(details).toContainText("Enter a full https:// link.");

    await page.getByLabel("GSTIN").fill("29ABCDE1234F1Z5");
    await page.getByLabel("Website").fill("https://sharma.example");
    await page.getByLabel("Google Drive folder").fill("https://drive.google.com/drive/folders/x");
    await details.locator('[data-slot="save-record"]').click();
    await expect(confirmation(page)).toContainText(
      `${name}'s website will be set to https://sharma.example.`,
    );
    await expect(confirmation(page)).toContainText(
      `${name}'s GSTIN will be set to 29ABCDE1234F1Z5.`,
    );
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Details saved")).toBeVisible();
    await expect(details.locator('[data-slot="record-link"]').first()).toHaveAttribute(
      "href",
      "https://sharma.example",
    );

    // The Owner's own notes, and the history names who did what.
    const notes = record(page, "Your notes");
    await notes.locator('[data-slot="edit-record"]').click();
    await page.getByLabel("Only you see these").fill("Pays late, always polite.");
    await notes.locator('[data-slot="save-record"]').click();
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Notes saved")).toBeVisible();

    // The history is the header's History sheet (V5a; the Activity tab is gone).
    await page.locator('[data-slot="history-open"]:visible').click();
    const history = page.locator('[data-slot="history-sheet"] [data-slot="client-activity"]');
    await expect(history).toContainText("changed the GSTIN, website and Drive link");
    await expect(history).toContainText("changed the Owner's notes");
    await page.keyboard.press("Escape");
    await expect(history).toHaveCount(0);

    // The Drive folder is a row of Work, opening in a new tab.
    await page.locator('[data-slot="client-tabs"]').getByRole("link", { name: "Work" }).click();
    await expect(page.locator('[data-slot="client-drive"] a')).toHaveAttribute("target", "_blank");
  });

  test("deletes a draft nothing else uses, edited or not; a used draft says it stays (V5b-0 item 8)", async ({
    page,
  }, info) => {
    const spare = nameOf(info, "Spare draft");
    const kept = nameOf(info, "Kept draft");
    const spareId = await seedClient(spare);
    const keptId = await seedClient(kept);
    // Its own edit is its own history: never use (owner 2026-10-22, item 8).
    await serviceRest(`clients?id=eq.${spareId}`, {
      method: "PATCH",
      body: JSON.stringify({ city: "Udupi" }),
    });
    // Another record pointing at it is use: a contact of the draft.
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    await serviceInsert("client_contacts", {
      org_id: org?.id,
      client_id: keptId,
      name: "Kavya Rao",
    });

    await openClient(page, keptId, kept);
    await menu(page, kept).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const used = page.getByRole("alertdialog", { name: `“${kept}” is in use` });
    await expect(used).toContainText("In use — it stays.");
    await expect(used.getByRole("button", { name: `Delete ${kept}` })).toHaveCount(0);
    await phoneLooks(page);
    await used.getByRole("button", { name: "Close" }).click();
    await expect(used).toBeHidden();
    await expect(pageHeader(page)).toContainText(kept);

    await openClient(page, spareId, spare);
    await menu(page, spare).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog", { name: `Delete client “${spare}”?` });
    await expect(confirm).toContainText("Nothing else uses this draft");
    await confirm.getByRole("button", { name: `Delete ${spare}` }).click();
    // The page is gone: the Clients list takes its place.
    await expect(page).toHaveURL(/\/clients$/);
    expect(await serviceSelect(`clients?id=eq.${spareId}&select=id`)).toEqual([]);
    await removeClientFixture(kept);
  });

  test("a long name in a window's button takes a second line, and Cancel stays in sight; a short one stays as it was", async ({
    page,
  }, info) => {
    const boxes = async (name: string) => {
      const id = await seedClient(name, USERS.admin.email);
      await activateAsOwner(id);
      await openClient(page, id, name);
      await menu(page, name).click();
      await page.getByRole("menuitem", { name: "Close" }).click();
      const close = page.getByRole("alertdialog", { name: `Close ${name}?` });
      const commit = close.getByRole("button", { name: `Close ${name}` });
      const cancel = close.getByRole("button", { name: "Cancel" });
      await expect(commit).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await animationsSettled(page);
      expect(await close.evaluate((window_) => window_.scrollWidth - window_.clientWidth)).toBe(0);
      const [red, out, around] = await Promise.all(
        [commit, cancel, close].map(async (one) => (await one.boundingBox())!),
      );
      expect(red!.x).toBeGreaterThanOrEqual(around!.x);
      expect(red!.x + red!.width).toBeLessThanOrEqual(around!.x + around!.width);
      return { red: red!, out: out! };
    };
    const long = await boxes(nameOf(info, "Harbour Dental and Orthodontic Care of Koramangala"));
    if ((page.viewportSize()?.width ?? 0) < 768) return;
    expect(long.red.height).toBeGreaterThan(long.out.height);
    const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
    expect(middle(long.red)).toBeCloseTo(middle(long.out), 0);
    // The second one fits where its hidden waiting words ("Closing …") don't.
    for (const name of [`Kite ${info.project.name}`, `Dr. Ambedkar ${info.project.name}s`]) {
      const { red, out } = await boxes(name);
      expect(red.height, name).toBe(out.height);
    }
  });

  test.describe("a held answer", () => {
    // A save sent through the service worker never meets the route.
    test.use({ serviceWorkers: "block" });
    test("while a window's button works, it keeps its size, so the window never jumps", async ({
      page,
    }, info) => {
      test.skip((page.viewportSize()?.width ?? 0) < 768, "a laptop's row of buttons");
      // One route, before the page is opened and to the end (must-know: CI's Chrome 153), with a switch inside.
      let held: Promise<void> | null = null;
      await page.route("**/*", async (route) => {
        if (held && route.request().method() === "POST") await held;
        await route.fallback();
      });
      for (const name of [
        `Dr. Ambedka ${info.project.name}s`,
        nameOf(info, "Harbour Dental and Orthodontic Care of Indiranagar"),
      ]) {
        const id = await seedClient(name, USERS.admin.email);
        await activateAsOwner(id);
        await openClient(page, id, name);
        await menu(page, name).click();
        await page.getByRole("menuitem", { name: "Close" }).click();
        const close = page.getByRole("alertdialog", { name: `Close ${name}?` });
        const commit = close.locator('[data-slot="button"][data-variant="primary"]');
        await animationsSettled(page);
        const rest = [await commit.boundingBox(), await close.boundingBox()];
        let answer: () => void = () => undefined;
        held = new Promise<void>((resolve) => (answer = resolve));
        await commit.click();
        await expect(commit).toContainText("Closing");
        await animationsSettled(page);
        expect([await commit.boundingBox(), await close.boundingBox()], name).toEqual(rest);
        held = null;
        answer();
        await expect(close).toBeHidden();
      }
    });
  });

  test("assigns an Admin and moves the client through its life, each confirmed by name", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Lifecycle");
    const id = await seedClient(name);
    await openClient(page, id, name);

    // No Admin yet: Activate is not offered, the assignment is.
    await menu(page, name).click();
    await expect(page.getByRole("menuitem", { name: "Activate" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Choose who runs it" }).click();
    const assign = page.getByRole("alertdialog", { name: `Choose who runs ${name}` });
    await assign.getByRole("combobox").click();
    await page.getByRole("option", { name: "Local Admin" }).click();
    await assign.getByRole("button", { name: "Make Local Admin the Admin" }).click();
    await expect(page.getByText(`Local Admin runs ${name} now`)).toBeVisible();

    await menu(page, name).click();
    await page.getByRole("menuitem", { name: "Activate" }).click();
    await phoneLooks(page);
    await page.getByRole("button", { name: `Activate ${name}` }).click();
    await expect(banner(page)).toHaveCount(0);

    await menu(page, name).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await phoneLooks(page);
    await page.getByRole("button", { name: `Pause ${name}` }).click();
    await expect(banner(page)).toContainText("Paused");
    // Paused stays editable (kickoff 3 decision 17).
    await page.locator('[data-slot="client-tabs"]').getByRole("link", { name: "About" }).click();
    await expect(record(page, "Details").locator('[data-slot="edit-record"]')).toBeVisible();

    await menu(page, name).click();
    await page.getByRole("menuitem", { name: "Close" }).click();
    const close = page.getByRole("alertdialog", { name: `Close ${name}?` });
    await close.getByLabel("Reason (optional)").fill("Moved to another studio");
    await close.getByRole("button", { name: `Close ${name}` }).click();
    await expect(banner(page)).toContainText("Inactive");

    await page.locator('[data-slot="history-open"]:visible').click();
    const history = page.locator('[data-slot="history-sheet"] [data-slot="client-activity"]');
    await expect(history).toContainText("made Local Admin the Admin");
    await expect(history).toContainText("paused the client");
    await expect(history).toContainText("closed the client");
    await expect(history).toContainText("Moved to another studio");
    // The History sheet is a layer: closed before the header's ⋯.
    await page.keyboard.press("Escape");
    await expect(history).toHaveCount(0);

    await menu(page, name).click();
    await page.getByRole("menuitem", { name: "Reactivate" }).click();
    await page.getByRole("button", { name: `Reactivate ${name}` }).click();
    await expect(banner(page)).toHaveCount(0);
  });

  test("contacts: the first is primary, archiving the primary asks who takes over", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Contacts");
    const id = await seedClient(name);
    await openClient(page, id, name, "/about");

    for (const person of ["Meera Rao", "Arjun Das"]) {
      await page.getByRole("button", { name: "Add a contact" }).click();
      const sheet = page.getByRole("dialog", { name: "Add a contact" });
      await sheet.getByLabel("Name").fill(person);
      await sheet.getByLabel("Phone").fill("98450 12345");
      await sheet.getByRole("button", { name: "Add contact" }).click();
      await expect(page.getByText(`${person} added`)).toBeVisible();
      await expect(sheet).toBeHidden();
    }
    // The primary contact leads the list; each has their number and Call.
    const rows = page.locator('[data-slot="contact-row"]');
    await expect(rows.first()).toContainText("Meera Rao");
    await expect(rows.first()).toHaveAttribute("data-primary", "");
    await expect(rows.first()).toContainText("98450 12345");
    await expect(rows.first().locator('[data-slot="call-contact"]')).toHaveAttribute(
      "href",
      "tel:9845012345",
    );

    await rows
      .filter({ hasText: "Meera Rao" })
      .getByRole("link", { name: "Meera Rao", exact: true })
      .click();
    await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);
    await hydrated(page);
    await menu(page, "Meera Rao").click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    const archive = page.getByRole("alertdialog", { name: "Archive Meera Rao?" });
    await phoneLooks(page);
    await archive.getByRole("button", { name: "Archive Meera Rao" }).click();
    await expect(archive).toContainText("Choose the next primary contact.");
    await archive.getByRole("combobox").click();
    await page.getByRole("option", { name: "Arjun Das" }).click();
    await archive.getByRole("button", { name: "Archive Meera Rao" }).click();
    await expect(page.getByText("Meera Rao is archived")).toBeVisible();

    // The confirmation's commit backed its entry out, and the select's picked on the way
    // (overlay-history, the v3.5 walk): one back returns to the client, as after the back gesture.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/clients/${id}/about$`));
    await expect(rows.filter({ hasText: "Arjun Das" })).toHaveAttribute("data-primary", "");
    // An archived contact leaves the list for the collapsed "Archived (1)" at its foot.
    await expect(rows.filter({ hasText: "Meera Rao" })).toHaveCount(0);
    const archived = page.locator('[data-slot="archived-section"]');
    const meera = archived.locator('[data-slot="archived-item"]', { hasText: "Meera Rao" });
    await expect(meera).toBeHidden();
    await archived.locator('[data-slot="archived-toggle"]').click();
    await expect(meera).toBeVisible();
  });

  test("the brand: a swatch list and a font list, and a logo the list shows", async ({
    page,
    context,
  }, info) => {
    const name = nameOf(info, "Brand");
    const id = await seedClient(name);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openClient(page, id, name, "/about");

    const brand = record(page, "Brand");
    await expect(brand).toContainText("No logo, colours or fonts yet.");
    await brand.locator('[data-slot="edit-record"]').click();
    await expect(brand).toContainText("No colours yet");
    await brand.getByRole("button", { name: "Add colour" }).click();
    await page.getByLabel("Colour 1 name", { exact: true }).fill("Primary");
    // The hex field takes what is typed or pasted as # and six upper-case digits.
    await page.getByLabel("Colour 1 hex", { exact: true }).fill("e11d48");
    await expect(page.getByLabel("Colour 1 hex", { exact: true })).toHaveValue("#E11D48");
    await brand.getByRole("button", { name: "Add colour" }).click();
    await page.getByLabel("Colour 2 hex", { exact: true }).fill("#11");
    await brand.locator('[data-slot="save-record"]').click();
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    // Each refusal sits under its own row.
    const second = brand.locator('[data-slot="brand-color-row"]').nth(1);
    await expect(second).toContainText("Name the colour.");
    await expect(second).toContainText("A colour is a 6-digit hex value like #E11D48.");

    await page.getByLabel("Colour 2 name", { exact: true }).fill("Ink");
    await page.getByLabel("Colour 2 hex", { exact: true }).fill("111111");
    await brand.getByRole("button", { name: "Move colour 2 up" }).click();
    await expect(page.getByLabel("Colour 1 name", { exact: true })).toHaveValue("Ink");
    await brand.getByRole("button", { name: "Add font" }).click();
    await page.getByLabel("Font 1 name", { exact: true }).fill("Inter");
    await page.getByLabel("Font 1 note", { exact: true }).fill("headings");
    await brand.locator('[data-slot="save-record"]').click();
    await expect(confirmation(page)).toContainText(`${name}'s colour Ink #111111 will be added.`);
    await expect(confirmation(page)).toContainText(
      `${name}'s colour Primary #E11D48 will be added.`,
    );
    await expect(confirmation(page)).toContainText(
      `${name}'s font Inter (headings) will be added.`,
    );
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Brand saved")).toBeVisible();

    // Read mode: a swatch and its name per colour, in order; a tap copies the hex, its name says it.
    const swatches = brand.locator('[data-slot="brand-color"]');
    await expect(swatches).toHaveCount(2);
    // Its name, and its code to read.
    await expect(swatches.first()).toHaveText("Ink#111111");
    await expect(swatches.nth(1)).toHaveAccessibleName("Primary #E11D48. Copy the hex value");
    await expect(brand.locator('[data-slot="brand-fonts"]')).toHaveText("Inter (headings) · fonts");
    await swatches.nth(1).click();
    await expect(page.getByText("Copied #E11D48")).toBeVisible();

    // A removal is named too.
    await brand.locator('[data-slot="edit-record"]').click();
    await brand.getByRole("button", { name: "Remove colour 1" }).click();
    await brand.locator('[data-slot="save-record"]').click();
    await expect(confirmation(page)).toContainText(`${name}'s colour Ink #111111 will be removed.`);
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(swatches).toHaveCount(1);

    // The logo is changed inside Edit, and saved as it is chosen.
    await brand.locator('[data-slot="edit-record"]').click();
    await brand.getByRole("button", { name: "Add logo" }).click();
    const sheet = page.locator('[data-slot="image-upload-sheet"]');
    await page
      .locator('[data-slot="image-upload-input"]')
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await sheet.getByRole("button", { name: "Save logo" }).click();
    await expect(page.getByText(`${name} logo saved`)).toBeVisible();
    await brand.getByRole("button", { name: "Cancel" }).click();
    await expect(brand.locator('[data-slot="edit-record"]')).toBeVisible();
    await expect(brand.locator('[data-slot="file-image"]')).toBeVisible();

    await page.goto("/clients?state=all");
    await hydrated(page);
    await page.locator('[data-slot="data-search"] input').fill(name);
    await expect(clientRow(page, name).locator('[data-slot="file-image"]')).toBeVisible();
  });
});

test.describe("an Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("a client of theirs with nothing running says so, and that nothing is due", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Quiet");
    await activateAsOwner(await seedClient(name, USERS.admin.email));
    await page.goto("/clients");
    await hydrated(page);
    await page.locator('[data-slot="data-search"] input').fill(name);
    await expect(clientRow(page, name)).toContainText("Nothing running now");
    await expect(clientRow(page, name)).toContainText("Nothing due");
    await removeClientFixture(name);
  });

  test("sees their client, edits it, and never the Owner's notes or lifecycle", async ({
    page,
  }, info) => {
    const mine = nameOf(info, "Admins own");
    const other = nameOf(info, "Not theirs");
    const id = await seedClient(mine, USERS.admin.email);
    await activateAsOwner(id);
    await rpcAs(USERS.admin.email, USERS.admin.password, "project_create", {
      client_id: id,
      name: "Monthly posts",
      recurrence: "monthly",
      stages: [],
      items: ["Post", "Reel"],
    });
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_pause", { client_id: id });
    const otherId = await seedClient(other);

    await page.goto("/clients");
    await hydrated(page);
    // Kickoff 7 amendment B (7.3): an Admin adds a client too, theirs and Active, with no Admin
    // picker (`client-work.spec.ts`).
    await expect(page.getByRole("button", { name: "New client" })).toHaveCount(1);
    await page.locator('[data-slot="data-search"] input').fill(`(${info.project.name})`);
    // An Admin's list opens on Active too (3B review): the paused client waits behind "All
    // states"; another Admin's client never shows.
    await expect(page.locator('[data-filter="state"]')).toHaveText("Active");
    await expect(clientRow(page, mine)).toHaveCount(0);
    await page.locator('[data-filter="state"]').click();
    await page.getByRole("option", { name: "All states" }).click();
    // An Admin's row also says how much is open and done: every cycle's, then this one's.
    await expect(clientRow(page, mine)).toContainText(`${mine} · Paused`);
    await expect(clientRow(page, mine)).toContainText("2 open · 0 of 2 done");
    await expect(clientRow(page, other)).toHaveCount(0);

    await openClient(page, id, mine);
    await expect(banner(page)).toContainText("Only the Owner can change this.");
    await menu(page, mine).click();
    await expect(page.getByRole("menuitem", { name: "Edit details" })).toBeVisible();
    // Nor the Owner's Delete of a draft (V5a 6c).
    await expect(
      page.getByRole("menuitem", { name: /Admin|runs it|Pause|Close|Activate|Delete/ }),
    ).toHaveCount(0);
    // Edit details from the ⋯ opens About, already editing.
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${id}/about$`));
    await page.getByLabel("City").fill("Mangaluru");
    await record(page, "Details").locator('[data-slot="save-record"]').click();
    await expect(confirmation(page)).toContainText(`${mine}'s city will be set to Mangaluru.`);
    await confirmation(page).getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Details saved")).toBeVisible();
    // The Owner's notes are not a part of an Admin's About.
    await expect(record(page, "Brand")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your notes" })).toHaveCount(0);
    await expect(page.getByText("Only you see these")).toHaveCount(0);

    // Another Admin's client, or none of theirs, is not found.
    await page.goto(`/clients/${otherId}`);
    await expect(page.getByText("Page not found")).toBeVisible();
  });

  // v2.0 X3 (advisor, #89): the client's one read (`client_overview()`) carries the Owner's notes
  // only where RLS shows them; an Admin's page, its HTML and its RSC payload, never holds them.
  test("the Owner's notes never reach the Admin's client pages, not even in their data", async ({
    page,
    browser,
  }, info) => {
    const name = nameOf(info, "Admins notes");
    const id = await seedClient(name, USERS.admin.email);
    await activateAsOwner(id);
    const secret = `Owner-only note ${info.project.name} zq9-x3-owner-private`;
    const saved = await serviceRest("client_private?on_conflict=client_id", {
      method: "POST",
      headers: { "content-type": "application/json", prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ client_id: id, owner_notes: secret }),
    });
    expect(saved.ok, "the Owner's note is seeded").toBe(true);
    const [row] = await serviceSelect<{ owner_notes: string }>(
      `client_private?client_id=eq.${id}&select=owner_notes`,
    );
    expect(row?.owner_notes).toBe(secret);

    for (const path of [`/clients/${id}`, `/clients/${id}/about`]) {
      const html = await page.request.get(path);
      expect(html.status()).toBe(200);
      const htmlBody = await html.text();
      expect(htmlBody, `${path}: the Admin's page rendered their client`).toContain(name);
      expect(htmlBody, `${path}: the page never holds the Owner's note`).not.toContain(secret);
      const flight = await page.request.get(path, { headers: { RSC: "1" } });
      expect(flight.status()).toBe(200);
      expect(await flight.text(), `${path}: nor its RSC payload`).not.toContain(secret);
    }

    // The control: About as the Owner does hold the note, so the checks above look for something
    // the page would carry if RLS let it through.
    const about = `/clients/${id}/about`;
    const owner = await browser.newContext({ storageState: storageStateFor("owner") });
    try {
      const ownerHtml = await owner.request.get(about);
      expect(ownerHtml.status()).toBe(200);
      expect(await ownerHtml.text(), "the Owner's page holds the note").toContain(secret);
      const ownerFlight = await owner.request.get(about, { headers: { RSC: "1" } });
      expect(await ownerFlight.text(), "and its RSC payload").toContain(secret);
    } finally {
      await owner.close();
    }
  });
});

test.describe("Staff", () => {
  test.use({ storageState: storageStateFor("staff") });

  test("cannot open Clients", async ({ page }) => {
    await page.goto("/clients");
    await expect(page).toHaveURL(/\/forbidden(\?|$)/);
  });
});

test.describe("installed on a phone: the back order of the client screens (§14.2)", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.skip(({ isMobile }) => !isMobile, "the installed app is a phone");

  test("list → client → views and filters → one back each", async ({ page, reloadGuard }, info) => {
    const name = nameOf(info, "Back");
    const id = await seedClient(name);
    await runInstalled(page);
    await page.goto("/today");
    await page.goto("/clients");
    await hydrated(page);

    // Filters and search are view controls: no history.
    await page.locator('[data-filter="state"]').click();
    const options = page.getByRole("listbox");
    await expect(options).toBeVisible();
    // Back closes the open select first (§14.2 a).
    await page.goBack();
    await expect(options).toBeHidden();
    await expect(page).toHaveURL(/\/clients$/);
    await page.locator('[data-filter="state"]').click();
    await page.getByRole("option", { name: "All states" }).click();
    await page.locator('[data-slot="data-search"] input').fill(name);

    // The row opens the client, and nothing else is on it (who runs it is on the client's page).
    const row = clientRow(page, name);
    await expect(row.getByRole("button")).toHaveCount(0);
    await row.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/clients/${id}$`));
    await hydrated(page);
    const tabs = page.locator('[data-slot="client-tabs"]');
    // Two tabs (the calm Clients): Work and About. The history is the header's History sheet, a
    // layer back closes, and the old Activity path opens it on Work (replaced, no history).
    await expect(tabs.getByRole("link")).toHaveText(["Work", "About"]);
    await tabs.getByRole("link", { name: "About" }).click();
    await expect(page).toHaveURL(/\/about$/);
    await page.locator('[data-slot="history-open"]:visible').click();
    const historySheet = page.locator(
      '[data-slot="review-sheet"]:has([data-slot="history-sheet"])',
    );
    await expect(historySheet).toBeVisible();
    await expectBackStack(page, [{ closes: historySheet, url: /\/about$/ }]);

    // The header's ⋯ is a layer. Edit details from Work switches to About (a replace) and starts
    // editing.
    await tabs.getByRole("link", { name: "Work" }).click();
    await expect(page).toHaveURL(new RegExp(`/clients/${id}$`));
    await menu(page, name).click();
    const items = page.getByRole("menu");
    await expect(items).toBeVisible();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(record(page, "Details").locator('[data-slot="save-record"]')).toBeVisible();
    // Back with nothing changed leaves edit mode; the next back leaves the client for the list.
    await page.goBack();
    await expect(record(page, "Details").locator('[data-slot="edit-record"]')).toBeVisible();
    await expectBackStack(page, [{ url: /\/clients\?/ }, { url: /\/today$/ }]);

    // The old Activity tab's address: Work with the History sheet open, the address cleaned by
    // replace. The redirect runs after the shell has streamed, so Next finishes it as
    // a document load (as the /forbidden bounce does): the old link's own answer.
    reloadGuard.allow(/\/clients\/[^/]+\?history=1$/);
    await page.goto(`/clients/${id}/activity`);
    await hydrated(page);
    await expect(historySheet).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/clients/${id}$`));
  });

  test("the New client and Add contact sheets close on back", async ({ page }, info) => {
    const name = nameOf(info, "Sheets");
    const id = await seedClient(name);
    await runInstalled(page);
    await page.goto("/clients");
    await hydrated(page);
    await page.getByRole("button", { name: "New client" }).click();
    const create = page.getByRole("dialog", { name: "New client" });
    await expect(create).toBeVisible();
    await expectBackStack(page, [{ closes: create, url: /\/clients$/ }]);

    await page.goto(`/clients/${id}/about`);
    await hydrated(page);
    await page.getByRole("button", { name: "Add a contact" }).click();
    const add = page.getByRole("dialog", { name: "Add a contact" });
    await expect(add).toBeVisible();
    await expectBackStack(page, [{ closes: add, url: new RegExp(`/clients/${id}/about$`) }]);
  });

  test("a contact is one level deeper; back returns to the client", async ({ page }, info) => {
    const name = nameOf(info, "Contact back");
    const id = await seedClient(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    // The first live contact of a client is its primary one (by trigger).
    await serviceInsert("client_contacts", {
      org_id: org?.id,
      client_id: id,
      name: "Kavya Shetty",
    });
    await runInstalled(page);
    await page.goto(`/clients/${id}`);
    await hydrated(page);
    // Work's one contact, the primary, opens too: back returns to Work.
    await page
      .locator('[data-slot="contact-row"]')
      .getByRole("link", { name: "Kavya Shetty", exact: true })
      .click();
    await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);
    await hydrated(page);
    // Edit from the contact's ⋯; back leaves edit mode, then the contact.
    await menu(page, "Kavya Shetty").click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(record(page, "Contact").locator('[data-slot="save-record"]')).toBeVisible();
    await page.goBack();
    await expect(record(page, "Contact").locator('[data-slot="edit-record"]')).toBeVisible();
    await expectBackStack(page, [{ url: new RegExp(`/clients/${id}$`) }]);
  });

  test("the lifecycle confirmations close on back and leave the client in place", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Lifecycle back");
    const id = await seedClient(name, USERS.admin.email);
    const here = new RegExp(`/clients/${id}$`);
    await runInstalled(page);
    await page.goto("/clients");

    /** Opens the ⋯, picks the move, and backs out of its named confirmation. */
    async function backOutOf(move: string) {
      await openClient(page, id, name);
      await menu(page, name).click();
      const items = page.getByRole("menu");
      await expect(items).toBeVisible();
      // The menu is a layer of its own.
      await expectBackStack(page, [{ closes: items, url: here }]);
      await menu(page, name).click();
      await page.getByRole("menuitem", { name: move }).click();
      const confirm = page.getByRole("alertdialog", { name: `${move} ${name}?` });
      await expect(confirm).toBeVisible();
      await expectBackStack(page, [{ closes: confirm, url: here }]);
      await expect(pageHeader(page)).toContainText(name);
    }

    // A draft with an Admin: Activate. Backing out moved nothing.
    await backOutOf("Activate");
    await expect(banner(page)).toContainText("Not active yet");
    await activateAsOwner(id);
    await backOutOf("Pause");
    await backOutOf("Close");
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_close", { client_id: id });
    await backOutOf("Reactivate");
    await expect(banner(page)).toContainText("Inactive");
  });

  test("Choose who runs it: back closes the select sheet, then the dialog", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Assign back");
    const id = await seedClient(name);
    const here = new RegExp(`/clients/${id}$`);
    await runInstalled(page);
    await page.goto("/clients");
    await openClient(page, id, name);
    await menu(page, name).click();
    await page.getByRole("menuitem", { name: "Choose who runs it" }).click();
    const assign = page.getByRole("alertdialog", { name: `Choose who runs ${name}` });
    await assign.getByRole("combobox").click();
    // Below 768px a select's list is a nested sheet (§14.2 a).
    const sheet = page.locator('[data-slot="select-sheet"]');
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [
      { closes: sheet, url: here },
      { closes: assign, url: here },
    ]);
    await expect(pageHeader(page)).toContainText(name);
  });

  test("a contact's ⋯ and its confirmations close on back, the top layer first", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Contact menu");
    const id = await seedClient(name);
    const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
    const contact = async (person: string) =>
      (
        await serviceInsert<{ id: string }>("client_contacts", {
          org_id: org?.id,
          client_id: id,
          name: person,
        })
      ).id;
    // The first live contact is the primary one (by trigger).
    const primary = await contact("Meera Rao");
    const other = await contact("Arjun Das");
    const gone = await contact("Old Contact");
    await rpcAs(USERS.owner.email, USERS.owner.password, "client_contact_archive", {
      contact_id: gone,
    });
    await runInstalled(page);
    await page.goto(`/clients/${id}/about`);
    await hydrated(page);

    // The archived contact waits under "Archived (1)": opening it adds no history (a view
    // control, §14.2 d); its row's ⋯ (the Owner's Delete) is a sheet that back closes.
    const about = new RegExp(`/clients/${id}/about$`);
    const archived = page.locator('[data-slot="archived-section"]');
    await archived.locator('[data-slot="archived-toggle"]').click();
    const oldRow = archived.locator('[data-slot="archived-item"]', { hasText: "Old Contact" });
    await expect(oldRow).toBeVisible();
    await expect(oldRow.getByRole("button", { name: "Restore Old Contact" })).toBeVisible();
    await oldRow.getByRole("button", { name: "Actions for Old Contact" }).click();
    const rowSheet = page.locator('[data-slot="archived-item-actions"]');
    await expect(rowSheet).toBeVisible();
    await expect(rowSheet.getByRole("button", { name: "Delete" })).toBeVisible();
    await expectBackStack(page, [{ closes: rowSheet, url: about }]);

    // A contact that is not the primary: ⋯, Make primary, Archive.
    await page
      .locator('[data-slot="contact-row"]')
      .getByRole("link", { name: "Arjun Das", exact: true })
      .click();
    const otherPage = new RegExp(`/contacts/${other}$`);
    await expect(page).toHaveURL(otherPage);
    await hydrated(page);
    await menu(page, "Arjun Das").click();
    const items = page.getByRole("menu");
    await expect(items).toBeVisible();
    // The phone's ⋯ sheet names the contact on its title line (PP-sheet-4).
    await expect(items.locator('[data-slot="menu-sheet-title"]')).toHaveText("Arjun Das");
    await expect(items.locator('[data-slot="menu-sheet-title"]')).toBeVisible();
    await expectBackStack(page, [{ closes: items, url: otherPage }]);
    await menu(page, "Arjun Das").click();
    await page.getByRole("menuitem", { name: "Make primary" }).click();
    const makePrimary = page.getByRole("alertdialog", {
      name: "Make Arjun Das the primary contact?",
    });
    await expect(makePrimary).toBeVisible();
    await expectBackStack(page, [{ closes: makePrimary, url: otherPage }]);
    await menu(page, "Arjun Das").click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    const archiveOther = page.getByRole("alertdialog", { name: "Archive Arjun Das?" });
    await expect(archiveOther).toBeVisible();
    await expectBackStack(page, [{ closes: archiveOther, url: otherPage }]);
    // The contact is still one back from the client.
    await expectBackStack(page, [{ url: about }]);

    // The primary: Archive asks for the next primary through a select, a sheet on a phone.
    const primaryPage = new RegExp(`/contacts/${primary}$`);
    await page.goto(`/clients/${id}/contacts/${primary}`);
    await hydrated(page);
    await menu(page, "Meera Rao").click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    const archivePrimary = page.getByRole("alertdialog", { name: "Archive Meera Rao?" });
    await archivePrimary.getByRole("combobox").click();
    const sheet = page.locator('[data-slot="select-sheet"]');
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [
      { closes: sheet, url: primaryPage },
      { closes: archivePrimary, url: primaryPage },
    ]);

    // An archived contact's ⋯ holds Restore (no confirmation); the menu closes on back.
    const gonePage = new RegExp(`/contacts/${gone}$`);
    await page.goto(`/clients/${id}/contacts/${gone}`);
    await hydrated(page);
    await menu(page, "Old Contact").click();
    await expect(page.getByRole("menuitem", { name: "Restore" })).toBeVisible();
    await expectBackStack(page, [{ closes: page.getByRole("menu"), url: gonePage }]);
    await expect(pageHeader(page)).toContainText("Old Contact");
  });

  test("the logo sheet and the remove-logo confirmation close on back", async ({ page }, info) => {
    const name = nameOf(info, "Logo back");
    const id = await seedClient(name);
    const here = new RegExp(`/clients/${id}/about$`);
    const sheet = page.locator('[data-slot="image-upload-sheet"]');
    const brand = record(page, "Brand");
    await runInstalled(page);
    await openClient(page, id, name, "/about");

    // The logo is changed inside the brand's Edit, a layer under this one.
    await brand.locator('[data-slot="edit-record"]').click();
    await page.getByRole("button", { name: "Add logo" }).click();
    await expect(sheet).toBeVisible();
    await expectBackStack(page, [{ closes: sheet, url: here }]);

    await page.getByRole("button", { name: "Add logo" }).click();
    await page
      .locator('[data-slot="image-upload-input"]')
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await sheet.getByRole("button", { name: "Save logo" }).click();
    await expect(page.getByText(`${name} logo saved`)).toBeVisible();
    await expect(sheet).toBeHidden();

    await page.getByRole("button", { name: "Change logo" }).click();
    await sheet.getByRole("button", { name: "Remove logo" }).click();
    const remove = page.getByRole("alertdialog", { name: "Remove logo?" });
    await expect(remove).toBeVisible();
    // The confirmation sits on the sheet: back closes it, then the sheet.
    await expectBackStack(page, [
      { closes: remove, url: here },
      { closes: sheet, url: here },
    ]);
    // Nothing was removed, and Edit is still open: one more back leaves it.
    await expect(page.getByRole("button", { name: "Change logo" })).toBeVisible();
    await expectBackStack(page, [
      { closes: brand.locator('[data-slot="save-record"]'), url: here },
    ]);
    await expect(brand.locator('[data-slot="file-image"]')).toBeVisible();
  });

  test("brand edit mode is a layer; back with a change asks Discard changes?", async ({
    page,
  }, info) => {
    const name = nameOf(info, "Brand back");
    const id = await seedClient(name);
    const brand = record(page, "Brand");
    const discard = page.getByRole("alertdialog", { name: "Discard changes?" });
    await runInstalled(page);
    await page.goto("/clients");
    await openClient(page, id, name, "/about");

    // Nothing changed: one back leaves edit mode, the page stays.
    await brand.locator('[data-slot="edit-record"]').click();
    await expect(brand.locator('[data-slot="save-record"]')).toBeVisible();
    await page.goBack();
    await expect(brand.locator('[data-slot="edit-record"]')).toBeVisible();
    await expect(page).toHaveURL(/\/about$/);

    // A change: back asks; back on the dialog keeps editing; Discard leaves edit mode.
    await brand.locator('[data-slot="edit-record"]').click();
    await brand.getByRole("button", { name: "Add colour" }).click();
    await page.getByLabel("Colour 1 name", { exact: true }).fill("Primary");
    await page.goBack();
    await expect(discard).toBeVisible();
    await expect(page).toHaveURL(/\/about$/);
    await page.goBack();
    await expect(discard).toBeHidden();
    await expect(page.getByLabel("Colour 1 name", { exact: true })).toHaveValue("Primary");
    await page.goBack();
    await expect(discard).toBeVisible();
    await discard.getByRole("button", { name: "Discard changes" }).click();
    await expect(brand.locator('[data-slot="edit-record"]')).toBeVisible();
    await expect(brand).toContainText("No logo, colours or fonts yet.");

    // Every way out backed its entry out: one back leaves the client for the list.
    await expectBackStack(page, [{ url: /\/clients$/ }]);
  });
});
