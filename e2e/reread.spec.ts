import type { Page, Route, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";

import {
  asksForScreen,
  hideAndShow,
  holdScreenOnce,
  hydrated,
  memberIdOf,
  pageHeader,
  patchAs,
  removeClientFixture,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
  withoutLiveUpdates,
} from "./helpers";

/**
 * A re-read of the screen never stands in anybody's way (v7.1, ARCHITECTURE §14.2 i, ADR-0022): the app
 * asks for it when it comes back after 30 seconds, after somebody's change, after a save. The rules are
 * unit-tested (`reread.test.ts`); here is what a person meets while its answer is still on its way, never
 * comes, or lands under the finger.
 */
test.use({ storageState: storageStateFor("owner"), serviceWorkers: "block" });

/** The app put away and opened again more than 30 s later: it reads the screen again. */
async function comeBack(page: Page): Promise<void> {
  await page.clock.fastForward(31_000);
  await hideAndShow(page);
}

/** Every request for the screen at `path` from here on, met by `meet` with its number. */
async function meetRereads(
  page: Page,
  path: string,
  meet: (route: Route, number: number) => Promise<void>,
): Promise<{ count: () => number; sentOn: () => number }> {
  let count = 0;
  let sentOn = 0;
  page.on("request", (request) => {
    if (request.redirectedFrom() && asksForScreen(request, path)) sentOn += 1;
  });
  await page.route("**/*", (route) => {
    if (!asksForScreen(route.request(), path)) return route.fallback();
    count += 1;
    return meet(route, count);
  });
  return { count: () => count, sentOn: () => sentOn };
}

/** The next answer for the screen at `path`, as the server has it now, but kept until `release()`. */
async function keepAnswerOnce(page: Page, path: string) {
  let taken = false;
  let deliver: (() => Promise<void>) | null = null;
  await page.route("**/*", async (route) => {
    if (taken || !asksForScreen(route.request(), path)) return route.fallback();
    taken = true;
    const response = await route.fetch();
    deliver = () => route.fulfill({ response });
  });
  return { kept: () => deliver !== null, release: async () => deliver?.() };
}

/**
 * The next save's answer breaks off after its first letters, as a signal lost halfway through it does
 * (`page.route` can only end one early, which the browser takes for a whole answer). Before the first
 * `goto`; the returned function asks for it.
 */
async function breakOffNextSave(page: Page): Promise<() => Promise<unknown>> {
  await page.addInitScript(() => {
    const real = window.fetch;
    const line = { breaks: false };
    Object.assign(window, { __line: line });
    window.fetch = async (input, init) => {
      const answer = await real(input, init);
      if (!line.breaks || !new Headers(init?.headers).has("next-action")) return answer;
      line.breaks = false;
      const first = (await answer.body?.getReader().read())?.value?.slice(0, 6);
      const body = new ReadableStream<Uint8Array>({
        start: (own) => {
          if (first) own.enqueue(first);
          setTimeout(() => own.error(new TypeError("network error")), 50);
        },
      });
      return new Response(body, { status: answer.status, headers: answer.headers });
    };
  });
  return () => page.evaluate("window.__line.breaks = true");
}

/** An Active client of the seeded Admin's, named for the test. */
async function clientNamed(name: string): Promise<string> {
  await removeClientFixture(name);
  const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
  const row = await serviceInsert<{ id: string }>("clients", {
    org_id: org?.id,
    name,
    admin_id: await memberIdOf(USERS.admin.email),
  });
  await rpcAs(USERS.owner.email, USERS.owner.password, "client_activate", { client_id: row.id });
  return row.id;
}
const renamed = (id: string, name: string) =>
  patchAs(USERS.admin.email, USERS.admin.password, `clients?id=eq.${id}`, { name });
/** First in the list, whatever else the database holds. */
const named = (info: TestInfo, what: string) => `0 Reread ${what} ${info.project.name}`;
const row = (page: Page, name: string) =>
  page.locator("main").getByText(name, { exact: true }).filter({ visible: true }).first();

test("a tapped link opens at once, and Back goes at once, while the screen is still being read again", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.clock.install();
  await page.goto("/settings");
  await hydrated(page);
  const heading = (name: string) => pageHeader(page).getByRole("heading", { name });

  const first = await holdScreenOnce(page, "/settings");
  await comeBack(page);
  await expect.poll(first.asked, { message: "the screen is asked for again" }).toBe(true);
  // Until its answer came, the tap showed nothing at all: the old screen at the old address.
  await page.locator('[data-slot="settings-section"]').filter({ hasText: "Days off" }).click();
  await expect(page).toHaveURL(/\/settings\/days-off$/, { timeout: 1_500 });
  await expect(heading("Days off & holidays")).toBeVisible();
  await first.release();

  const second = await holdScreenOnce(page, "/settings/days-off");
  await comeBack(page);
  await expect.poll(second.asked).toBe(true);
  await page.goBack();
  await expect(heading("Settings")).toBeVisible({ timeout: 1_500 });
  await expect(page).toHaveURL(/\/settings$/);
  await second.release();
  await expect(heading("Settings")).toBeVisible();
});

test("a tapped screen has the line to itself: it is read again only once it has come", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.clock.install();
  await page.goto("/settings");
  await hydrated(page);
  // The router has the next screen's outline by then, and moves to it on the tap.
  await page.waitForLoadState("networkidle");
  const heading = (name: string) => pageHeader(page).getByRole("heading", { name });
  const old = await holdScreenOnce(page, "/settings");
  await comeBack(page);
  await expect.poll(old.asked).toBe(true);

  // The tap drops that re-read, and the counts it was for are read on the next screen instead.
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  const asked = await meetRereads(page, "/settings/days-off", async (route, number) => {
    if (number === 1) await released;
    return route.fallback();
  });
  await page.locator('[data-slot="settings-section"]').filter({ hasText: "Days off" }).click();
  await expect(page).toHaveURL(/\/settings\/days-off$/);
  await page.clock.runFor(2_000);
  // Read again beside its own answer, it landed a moment later and emptied what a Back shows at once.
  expect(asked.count(), "its own answer only").toBe(1);
  release();
  await expect(heading("Days off & holidays")).toBeVisible();
  await expect.poll(asked.count, { message: "then the counts" }).toBe(2);
});

test("one that gets no answer, or a server's error, changes nothing, and comes again by itself", async ({
  page,
}, info) => {
  const name = named(info, "answer");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto("/clients");
    await hydrated(page);
    await expect(row(page, name)).toBeVisible();
    await page.locator('[data-slot="data-search"] input').filter({ visible: true }).fill("reread");
    await renamed(id, `${name} renamed`);

    const asked = await meetRereads(page, "/clients", async (route, number) => {
      if (number === 1) return route.abort("internetdisconnected");
      if (number === 2)
        return route.fulfill({ status: 502, contentType: "text/html", body: "Bad" });
      return route.fallback();
    });
    // The whole page was loaded instead, and what was typed was gone (`fixtures.ts` fails the test on a
    // load nobody asked for).
    await comeBack(page);
    await expect.poll(asked.count).toBe(1);
    const search = page.locator('[data-slot="data-search"] input').filter({ visible: true });
    await expect(row(page, name)).toBeVisible();
    await expect(search).toHaveValue("reread");
    await page.clock.fastForward(5_000);
    await expect.poll(asked.count).toBe(2);
    await expect(row(page, name)).toBeVisible();
    // The signal is back: it does not wait for its turn.
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(row(page, `${name} renamed`)).toBeVisible();
    await expect(search).toHaveValue("reread");
    expect(asked.count(), "one request each time").toBe(3);
    // Without Next's own mark on its address the server sent each one on: a trip more every time.
    expect(asked.sentOn(), "answered at once").toBe(0);
  } finally {
    await removeClientFixture(`${name} renamed`);
    await removeClientFixture(name);
  }
});

test("a view chosen meanwhile changes at once with its address, and gets what somebody else changed", async ({
  page,
}, info) => {
  const name = named(info, "view");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto("/clients");
    await hydrated(page);
    await expect(row(page, name)).toBeVisible();
    const read = await holdScreenOnce(page, "/clients");
    await comeBack(page);
    await expect.poll(read.asked).toBe(true);

    await page.locator('[data-filter="state"]').filter({ visible: true }).click();
    await page.getByRole("option", { name: /^All/ }).click();
    await expect(page).toHaveURL(/\/clients\?state=all$/, { timeout: 1_500 });
    await renamed(id, `${name} renamed`);
    await read.release();
    await expect(row(page, `${name} renamed`)).toBeVisible();
    await expect(page).toHaveURL(/\/clients\?state=all$/);
  } finally {
    await removeClientFixture(`${name} renamed`);
    await removeClientFixture(name);
  }
});

test("nothing is read again over what is being typed, however late it is: it comes once that is over", async ({
  page,
}, info) => {
  const name = named(info, "typing");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto(`/clients/${id}/about`);
    await hydrated(page);
    let signal = false;
    const asked = await meetRereads(page, `/clients/${id}/about`, (route) =>
      signal ? route.fallback() : route.abort("internetdisconnected"),
    );
    await comeBack(page);
    await expect.poll(asked.count).toBe(1);

    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    const city = page.getByLabel("City");
    await city.fill("Mangaluru");
    await renamed(id, `${name} renamed`);
    signal = true;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.clock.fastForward(60_000);
    await expect(city).toHaveValue("Mangaluru");
    expect(asked.count(), "not while something is typed").toBe(1);

    await page.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Discard/ })
      .click();
    await page.clock.fastForward(2_000);
    await expect(pageHeader(page).getByRole("heading", { name: `${name} renamed` })).toBeVisible();
  } finally {
    await removeClientFixture(`${name} renamed`);
    await removeClientFixture(name);
  }
});

test("a change saved meanwhile stays: the older answer is never drawn over it", async ({
  page,
}, info) => {
  const name = named(info, "save");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    await page.clock.install();
    await page.goto(`/clients/${id}/about`);
    await hydrated(page);
    const older = await keepAnswerOnce(page, `/clients/${id}/about`);
    await comeBack(page);
    await expect.poll(older.kept, { message: "answered with the old name" }).toBe(true);

    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    await page.getByLabel("Name", { exact: true }).fill(`${name} saved`);
    await page.locator('[data-slot="save-record"]').filter({ visible: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Save" }).click();
    const heading = pageHeader(page).getByRole("heading", { name: `${name} saved` });
    await expect(heading).toBeVisible();
    await older.release();
    await page.waitForLoadState("networkidle");
    await expect(heading).toBeVisible();
  } finally {
    await removeClientFixture(`${name} saved`);
    await removeClientFixture(name);
  }
});

test("a save whose answer broke off is made up for once its form is closed, and every later re-read comes", async ({
  page,
}, info) => {
  // It was counted as over twice, and from then on no re-read was ever drawn again (v7.1's review).
  const name = named(info, "broken");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    const breakOff = await breakOffNextSave(page);
    await page.clock.install();
    await page.goto(`/clients/${id}/about`);
    await hydrated(page);
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit details" }).click();
    await page.getByLabel("City").fill("Mangaluru");
    const asked = await meetRereads(page, `/clients/${id}/about`, (route) => route.fallback());
    await breakOff();
    await page.locator('[data-slot="save-record"]').filter({ visible: true }).click();
    const confirm = page.getByRole("alertdialog");
    await confirm.getByRole("button", { name: "Save" }).click();
    await expect(confirm.locator('[data-slot="action-failed"]')).toBeVisible();
    await confirm.getByRole("button", { name: "Keep editing" }).click();
    // It may have been saved or not: the screen is read again, but not under what is still typed.
    await page.clock.fastForward(5_000);
    await expect(page.getByLabel("City")).toHaveValue("Mangaluru");
    expect(asked.count(), "not while something is typed").toBe(0);
    await page.getByRole("button", { name: "Cancel" }).filter({ visible: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Close" }).click();
    await page.clock.fastForward(2_000);
    await expect(page.locator("main").getByText("Mangaluru"), "it had been saved").toBeVisible();
    expect(asked.count()).toBe(1);

    await page.locator('[data-slot="page-back"]').filter({ visible: true }).click();
    await expect(page.locator('[data-filter="state"]').filter({ visible: true })).toBeVisible();
    await expect(row(page, name)).toBeVisible();
    await renamed(id, `${name} renamed`);
    await comeBack(page);
    await expect(row(page, `${name} renamed`)).toBeVisible();
  } finally {
    await removeClientFixture(`${name} renamed`);
    await removeClientFixture(name);
  }
});

test("a screen with a comma in its address is read again once, not without end", async ({
  page,
}) => {
  await withoutLiveUpdates(page);
  await page.clock.install();
  await page.goto("/forbidden?for=clients.manage,clients.edit");
  await hydrated(page);
  const asked = await meetRereads(page, "/forbidden", (route) => route.fallback());
  await comeBack(page);
  await expect.poll(asked.count).toBe(1);
  // The comma written another way (%2C) looked like another screen: asked for again, for as long as it stood.
  await page.waitForLoadState("networkidle");
  expect(asked.count()).toBe(1);
});

test("a tap in the moment its answer lands, then Back: the list comes, never its loading picture for good", async ({
  page,
}, info) => {
  const name = named(info, "landing");
  const id = await clientNamed(name);
  try {
    await withoutLiveUpdates(page);
    await page.goto("/clients");
    await hydrated(page);
    // A filter writes its address by hand (ADR-0018): Next asks a second time, and a tap then dropped it.
    const filter = page.locator('[data-filter="state"]').filter({ visible: true });
    await filter.click();
    await page.getByRole("option", { name: /^All/ }).click();
    await expect(page).toHaveURL(/\/clients\?state=all$/);
    const link = `a[href^="/clients/${id}"]`;
    await expect(page.locator(link).filter({ visible: true }).first()).toBeVisible();

    for (const after of [0, 12]) {
      const tapped = await page.evaluate(
        ({ selector, ms }) =>
          new Promise<boolean>((done) => {
            const tap = () => {
              const shown = [...document.querySelectorAll<HTMLElement>(selector)].find(
                (each) => each.getClientRects().length > 0,
              );
              shown?.click();
              done(shown !== undefined);
            };
            const landed = new PerformanceObserver((list) => {
              const its = (entry: PerformanceEntry) =>
                /_rsc/.test(entry.name) && new URL(entry.name).pathname === "/clients";
              if (!list.getEntries().some(its)) return;
              landed.disconnect();
              setTimeout(tap, ms);
            });
            landed.observe({ type: "resource" });
            (
              window as unknown as { next: { router: { refresh: () => void } } }
            ).next.router.refresh();
          }),
        { selector: link, ms: after },
      );
      expect(tapped, "the client stands there to be tapped").toBe(true);
      await expect(page).toHaveURL(new RegExp(`/clients/${id}`));
      await expect(pageHeader(page)).toContainText(name);
      await page.goBack();
      await expect(page).toHaveURL(/\/clients\?state=all$/);
      // The list itself: the client's page, with the same name on it, stands there until it is drawn.
      await expect(filter).toBeVisible();
      await expect(row(page, name)).toBeVisible();
      await expect(page.locator('main [data-slot="loading-state"]')).toHaveCount(0);
    }
  } finally {
    await removeClientFixture(name);
  }
});
