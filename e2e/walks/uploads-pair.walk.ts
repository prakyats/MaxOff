import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";

import { stagingSession } from "../../scripts/lib/staging-signin.mjs";
import { systemClock } from "../../src/core/time";
import { hydrated } from "../helpers";
import { asMember } from "./as-member";
import type { WalkRole } from "./as-role";
import { cancelOpen, makeTask, MARK } from "./owner-uploads";
import { justLooking } from "./role";
import { crewMember, isPhone } from "./task-steps";
import { photos } from "./uploads-steps";

/**
 * This version and `main` in turn, in the same minutes, on the same database, Drive and test accounts: how
 * long a Crew member waits when they open a task from the search, add three small pictures and leave one
 * out. Times only, a line a round in the job's log, the middle of each at the end. Not a check: nothing is
 * red for being slow, only for never coming (60 s).
 */
const ROUNDS = 7;
const NEVER = 60_000;
const NEW = (process.env.WALK_BASE ?? "").replace(/\/$/, "");
const LIVE = NEW.replace(/^https:\/\/[a-z0-9-]+-maxoff-staging\./, "https://main-maxoff-staging.");

type Side = { name: "new" | "main"; base: string; card: string; input: string; confirm: string };
const SIDES: Side[] = [
  {
    name: "new",
    base: NEW,
    card: "uploads-place",
    input: "uploads-files-input",
    confirm: "Leave it out",
  },
  {
    name: "main",
    base: LIVE,
    card: "handin-card",
    input: "handin-file-input",
    confirm: "Move to trash",
  },
];

/** A fresh window at one of the two, signed in; `end` signs it out again. */
async function open(browser: Browser, base: string, role: WalkRole) {
  const session = await stagingSession({
    base,
    role,
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const context = await browser.newContext({
    baseURL: base,
    timezoneId: "Asia/Kolkata",
    viewport: { width: 1280, height: 900 },
    storageState: {
      cookies: session.cookies.map((cookie) => ({
        ...cookie,
        expires: -1,
        sameSite: "Lax" as const,
      })),
      origins: [],
    },
  });
  const page = await context.newPage();
  return {
    page,
    end: async () => {
      await context.close();
      await session.end();
    },
  };
}

const now = () => systemClock().getTime();
const middle = (all: number[]) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;

test("the same steps on both, in turn", async ({ browser }, info) => {
  test.skip(isPhone(info), "once, at the laptop width");
  test.setTimeout(18 * 60_000);
  const crew = await crewMember();
  const admin = await open(browser, NEW, "admin");
  await admin.page.goto("/today");
  await hydrated(admin.page);
  const api = await asMember(admin.page);
  const [me] = await api<{ id: string }[]>(
    "member_directory?role=eq.admin&status=eq.active&select=id&order=created_at&limit=1",
  );
  const titleOf = (side: Side, round: number) => `${MARK} · Pair ${side.name} ${round}`;
  for (const side of SIDES)
    for (let round = 1; round <= ROUNDS; round += 1)
      await makeTask(api, titleOf(side, round), crew, me!.id);

  const times: Record<string, number[]> = {};
  try {
    for (let round = 1; round <= ROUNDS; round += 1) {
      for (const side of round % 2 ? SIDES : SIDES.toReversed()) {
        const { page, end } = await open(browser, side.base, "staff");
        const took: Record<string, number> = {};
        const time = async (what: string, there: () => Promise<void>) => {
          const from = now();
          await there();
          took[what] = now() - from;
          (times[`${side.name} ${what}`] ??= []).push(took[what]);
        };
        const soon = (target: Locator) => expect(target.first()).toBeVisible({ timeout: NEVER });
        await walkRound(page, side, titleOf(side, round), time, soon);
        process.stdout.write(`[pair] ${round} ${side.name}: ${JSON.stringify(took)}\n`);
        await end();
      }
    }
  } finally {
    for (const [what, all] of Object.entries(times).toSorted())
      process.stdout.write(
        `[pair] ${what}: middle ${middle(all)} ms, most ${Math.max(...all)}, of ${all.length}\n`,
      );
    await cancelOpen(api, "The comparison is done.");
    await admin.end();
  }
});

async function walkRound(
  page: Page,
  side: Side,
  title: string,
  time: (what: string, there: () => Promise<void>) => Promise<void>,
  soon: (target: Locator) => Promise<void>,
): Promise<void> {
  const card = page.locator(`[data-slot="${side.card}"]`);
  const input = card.locator(`[data-slot="${side.input}"]`);
  await time("all tasks", async () => {
    await page.goto("/tasks/all", { timeout: NEVER });
    await soon(page.getByRole("searchbox", { name: "Search tasks" }));
    await hydrated(page);
  });
  await justLooking(page);
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(title);
  const row = page.getByRole("link", { name: title }).filter({ visible: true });
  await soon(row);
  await time("open the task", async () => {
    await row.first().click();
    await soon(card);
  });
  const task = page.url().split("/").pop()!;
  const own = await asMember(page);
  await own("rpc/task_acknowledge", { task_id: task }).catch(() => null);
  await own("rpc/task_start", { task_id: task }).catch(() => null);
  await time("load the task", async () => {
    await page.reload({ timeout: NEVER });
    await soon(card);
    await expect(input).toHaveCount(1, { timeout: NEVER });
    await hydrated(page);
  });
  await page.waitForTimeout(1_000);
  const names = ["pair-1.jpg", "pair-2.jpg", "pair-3.jpg"];
  const pictures = await photos(page, names);
  await time("three pictures in Drive", async () => {
    await input.setInputFiles(pictures);
    for (const name of names)
      await soon(card.locator("li", { hasText: name }).filter({ hasText: "In Drive" }));
  });
  await card
    .locator("li", { hasText: "pair-2.jpg" })
    .getByRole("button", { name: /^Leave out/ })
    .first()
    .click();
  const sure = page.getByRole("alertdialog").getByRole("button", { name: side.confirm });
  await soon(sure);
  await time("left out", async () => {
    await sure.click();
    await soon(card.getByText("1 left out"));
  });
}
