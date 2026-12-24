import { type Page } from "@playwright/test";

import { addISTDays, todayIST } from "../src/core/time";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  holdReads,
  hydrated,
  inviteFixturePerson,
  memberIdOf,
  ownSession,
  removeClientFixture,
  removeFixturePerson,
  rpcAs,
  serviceInsert,
  serviceSelect,
  storageStateFor,
  USERS,
} from "./helpers";

/**
 * **The 6-second Undo never loses a decision** (`useDelayedSends`, `onLeaving`; 22 Dec 2026). An
 * Approve or a Mark done shows at once and is sent when its Undo has gone. Two moments lost one
 * without a word:
 *
 * - **Tapped while the page was still starting.** A row answers a tap as soon as React has hydrated
 *   it, and its effects run a moment later. The sender used to be made in one of those effects, so
 *   a Mark done handled in between faded its row, said "Marked Reel 1 done" and sent nothing; its
 *   Undo then said "Already sent" (CI: `client-work.spec` "the 6-second Undo", 1 and 18 Dec). The
 *   moment is made exact here, not left to luck (`tapAsItComesAlive`).
 * - **Kept, then the page reloaded.** What was waiting used to be sent as the page went, and the
 *   service worker hands such a request back to a page that is gone by then.
 *
 *   The page that comes back may have been read before the decision was recorded, so it reads
 *   itself once more (`sentAtLeaving`, `RefreshOnReturn`).
 *
 * "Approve all…" on the Owner's Today has its own sender: `today-routine.spec`.
 */
test.use({ storageState: storageStateFor("owner") });

const PASSWORD = "undo-sends-password";
/** Not "Undo …": a row on Approvals is a button that says the name, and specs beside this one tap "Undo". */
const nameOf = (who: string) => `Sends Later (${who})`;

/** A button of one row: the rows' selector, the row's own words, and the button's label. */
type Target = { rows: string; text: string; button: string };

/**
 * On every page opened from here on, taps `target` in the moment between the commit that makes it
 * tappable and that commit's effects: as React's turn ends, which is when a browser hands over a
 * tap that was waiting for it.
 */
async function tapAsItComesAlive(page: Page, target: Target) {
  await page.addInitScript(({ rows, text, button: label }) => {
    const button = () =>
      [...document.querySelectorAll(rows)]
        .filter((row) => row.checkVisibility() && row.textContent?.includes(text))
        .flatMap((row) => [...row.querySelectorAll("button")])
        .find((el) => el.textContent?.trim() === label);
    let state: "waiting" | "alive" | "tapped" = "waiting";
    // React's scheduler takes its turns from a MessageChannel.
    const onmessage = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage")!;
    window.MessageChannel = class extends MessageChannel {
      constructor() {
        super();
        const port = this.port1;
        Object.defineProperty(port, "onmessage", {
          set(turn: (event: MessageEvent) => void) {
            onmessage.set!.call(port, (event: MessageEvent) => {
              turn(event);
              if (state !== "alive") return;
              state = "tapped";
              button()?.click();
            });
          },
        });
      }
    };
    // React tells its DevTools hook about every commit, before the commit's effects run.
    type Fiber = { return: Fiber | null };
    const onCommitFiberRoot = (_: number, root: { current: Fiber }) => {
      const el = state === "waiting" ? button() : undefined;
      const key = el && Object.keys(el).find((name) => name.startsWith("__reactFiber$"));
      if (!key) return;
      let top = (el as unknown as Record<string, Fiber>)[key]!;
      while (top.return) top = top.return;
      if (top !== root.current) return;
      state = "alive";
      // Past the scheduler's 5 ms, so this turn ends here and the effects wait for the next one.
      const until = performance.now() + 10;
      while (performance.now() < until);
    };
    Object.defineProperty(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
      value: {
        supportsFiber: true,
        renderers: new Map(),
        inject: () => 1,
        onCommitFiberRoot,
        onCommitFiberUnmount() {},
        onPostCommitFiberRoot() {},
      },
    });
  }, target);
}

/** The ways a page is left inside the six seconds. Each sends whatever is still waiting. */
const LEAVING: { how: string; leave: (page: Page) => Promise<unknown> }[] = [
  {
    how: "the app is put away",
    leave: (page) =>
      page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }),
  },
  {
    how: "another tab is opened",
    leave: (page) => page.locator('[data-nav="tasks"]:visible').first().click(),
  },
  { how: "the page is reloaded", leave: (page) => page.reload() },
];

/** A person's leave rows: found by who they are, since a row says their first name alone. */
const leaveRowsOf = (memberId: string) =>
  `[data-slot="approval-group"][data-group="leave"] [data-slot="approval-row"][data-member="${memberId}"]`;
/** Approvals with every leave in view: other specs' requests may wait before a test's own. */
const APPROVALS = "/approvals?all=leave";

test("Approve, tapped as the page starts: Undo takes it back; kept, it is sent however the page is left", async ({
  page,
}, info) => {
  const who = `${info.project.name}-${info.repeatEachIndex}`;
  const email = `undo-sends-${who}@maxoff.local`;
  const name = nameOf(who);
  const { id } = await inviteFixturePerson(email, name);
  await acceptFixtureInvite(id, email, PASSWORD);
  try {
    // One request per way out, four days each: a weekend or a holiday never leaves one empty.
    for (const n of LEAVING.keys()) {
      const from = addISTDays(todayIST(), 12 + 8 * n);
      await rpcAs<string>(email, PASSWORD, "leave_submit", {
        type: "leave",
        start_date: from,
        end_date: addISTDays(from, 3),
      });
    }
    const approved = async () =>
      (
        await serviceSelect<{ state: string }>(
          `leave_requests?member_id=eq.${id}&state=eq.approved&select=state`,
        )
      ).length;
    const tapped = page.locator(`${leaveRowsOf(id)}[data-state="approved"]`);
    await tapAsItComesAlive(page, { rows: leaveRowsOf(id), text: "", button: "Approve" });

    await page.goto(APPROVALS);
    await expect(tapped).toHaveCount(1);
    // The notice's own: a row is a button too, and says this person's first name.
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(tapped).toHaveCount(0);
    await expect(page.getByText("Already sent")).toHaveCount(0);
    expect(await approved(), "undone: nothing was recorded").toBe(0);

    for (const [n, { how, leave }] of LEAVING.entries()) {
      await page.goto(APPROVALS);
      await expect(tapped).toHaveCount(1);
      await leave(page);
      await expect.poll(approved, `recorded when ${how}`).toBe(n + 1);
    }
  } finally {
    await removeFixturePerson(email);
  }
});

test("Approve, then a reload that reads the list first: the row goes by itself once it is recorded", async ({
  page,
}, info) => {
  const who = `list-${info.project.name}-${info.repeatEachIndex}`;
  const email = `undo-sends-${who}@maxoff.local`;
  const name = nameOf(who);
  const { id } = await inviteFixturePerson(email, name);
  await acceptFixtureInvite(id, email, PASSWORD);
  const from = addISTDays(todayIST(), 40);
  await rpcAs<string>(email, PASSWORD, "leave_submit", {
    type: "leave",
    start_date: from,
    end_date: addISTDays(from, 3),
  });
  const session = await ownSession(page, USERS.owner.email, USERS.owner.password);
  await page.goto(APPROVALS);
  await hydrated(page);
  const row = page.locator(leaveRowsOf(id));
  // The approval waits at the database, so the page that comes back is read before it is there.
  const approval = await holdReads("/rest/v1/rpc/leave_decide", session);
  try {
    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row).toHaveAttribute("data-state", "approved");
    await page.reload({ waitUntil: "commit" });
    // Seen in the frame that draws it: the approval must be recorded before the second reading.
    await page.waitForFunction(
      (waiting) => document.querySelector(waiting) !== null,
      `${leaveRowsOf(id)}[data-state="waiting"]`,
    );
    await expect.poll(approval.caught, "the approval left with the page").toBe(true);
    approval.release();
    await expect(row, "decided: the page read itself again").toHaveCount(0);
  } finally {
    approval.release();
    await removeFixturePerson(email);
  }
});

/** An Admin's row has Mark done; the Owner's only opens (the calm Clients, owner 23 Dec 2026). */
test.describe("as the client's Admin", () => {
  test.use({ storageState: storageStateFor("admin") });

  test("Mark done, tapped as the page starts: Undo takes it back; kept, it is sent however the page is left", async ({
    page,
  }, info) => {
    const client = `Undo sends client (${info.project.name}-${info.repeatEachIndex})`;
    const { admin, owner } = USERS;
    await removeClientFixture(client);
    try {
      const [org] = await serviceSelect<{ id: string }>("organizations?select=id&limit=1");
      const { id: clientId } = await serviceInsert<{ id: string }>("clients", {
        org_id: org?.id,
        name: client,
        admin_id: await memberIdOf(admin.email),
      });
      await rpcAs(owner.email, owner.password, "client_activate", { client_id: clientId });
      const projectId = await rpcAs<string>(admin.email, admin.password, "project_create", {
        client_id: clientId,
        name: "Early reels",
        recurrence: "monthly",
        stages: [],
        items: LEAVING.map((_, n) => `Reel ${n + 1}`),
      });
      const done = async () =>
        (
          await serviceSelect<{ state: string }>(
            `project_items?project_id=eq.${projectId}&state=eq.approved&select=state`,
          )
        ).length;
      const tapped = page.locator('[data-slot="item-row"][data-held]');
      await tapAsItComesAlive(page, {
        rows: '[data-slot="item-row"]',
        text: "Reel",
        button: "Mark done",
      });
      const project = `/clients/${clientId}/projects/${projectId}`;

      await page.goto(project);
      await expect(tapped).toHaveCount(1);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(tapped).toHaveCount(0);
      await expect(page.getByText("Already sent")).toHaveCount(0);
      expect(await done(), "undone: nothing was recorded").toBe(0);

      for (const [n, { how, leave }] of LEAVING.entries()) {
        await page.goto(project);
        await expect(tapped).toHaveCount(1);
        await leave(page);
        await expect.poll(done, `recorded when ${how}`).toBe(n + 1);
      }
    } finally {
      await removeClientFixture(client);
    }
  });
});
