import type { TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import {
  acceptFixtureInvite,
  expectNoHorizontalScroll,
  hydrated,
  inviteFixturePerson,
  removeFixturePerson,
  serviceInsert,
  storageStateFor,
} from "./helpers";
import { systemClock, todayIST } from "../src/core/time";

/**
 * v3.2 "Today" (owner-approved spec `docs/handoff/one-truth-spec.md` §A), calm since the owner's
 * 22 Dec 2026 (first names, one fact a row): the Owner's blocks in order, the one count shared with
 * the Approvals badge, and one budget of five rows with "+n more" from the heading's own count
 * (advisor review of #190, M3 and S6). The routine days' fold, its
 * sheet and the tap rules need set hours: `today-routine.spec.ts`, in the working-hours projects.
 * The Owner is shared by every project, so each project adds two people of its own with a day
 * waiting each; nothing here approves a day for good.
 */

const PASSWORD = "today-v32-local-password";
const who = (info: TestInfo, n: 1 | 2) => `today-v32-${n}-${info.project.name}@maxoff.local`;
/** Long, realistic names (v3.2.1: the owner's phone cut names to a letter). */
const nameOf = (info: TestInfo, n: 1 | 2) =>
  `${n === 1 ? "Lakshmi Venkataraman Iyer" : "Mohanakrishnan Subramaniam"} (${info.project.name})`;
/**
 * A Today row's name for them: the first name, or the whole one while another project's person of the
 * same first name is on the team (the projects run side by side, and `nameShortener` never lets two
 * people read alike).
 */
const rowNames = [
  /^Lakshmi( Venkataraman Iyer \(.+\))?$/,
  /^Mohanakrishnan( Subramaniam \(.+\))?$/,
];

/** Two people of this project, each with today's day waiting (Present, started an hour ago). */
async function routineDays(info: TestInfo): Promise<string[]> {
  const ids: string[] = [];
  for (const n of [1, 2] as const) {
    const person = await inviteFixturePerson(who(info, n), nameOf(info, n));
    await acceptFixtureInvite(person.id, who(info, n), PASSWORD);
    const day = await serviceInsert<{ id: string }>("attendance_days", {
      member_id: person.id,
      work_date: todayIST(),
      state: "pending_review",
      submitted_choice: "present",
      submitted_at: systemClock().toISOString(),
      started_at: new Date(systemClock().getTime() - 60 * 60 * 1000).toISOString(),
      proposed_by_system: false,
    });
    ids.push(day.id);
  }
  return ids;
}

async function cleanUp(info: TestInfo) {
  for (const n of [1, 2] as const) await removeFixturePerson(who(info, n));
}

test.describe("v3.2 the Owner's Today", () => {
  test.use({ storageState: storageStateFor("owner") });
  test.describe.configure({ mode: "serial" });

  test.afterEach(async ({}, info) => {
    await cleanUp(info);
  });

  test("four blocks in order; Needs you's count is the Approvals badge's", async ({
    page,
  }, info) => {
    await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    const main = page.locator('[data-slot="owner-today"]');
    const order = await main
      .locator(
        '[data-slot="today-approvals"], [data-slot="today-attention"], [data-slot="today-glance"]',
      )
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-slot")));
    expect(order[0]).toBe("today-approvals");
    expect(order.at(-1)).toBe("today-glance");
    // The old sections are gone (nothing appears twice).
    for (const gone of ["today-my-tasks", "today-tasks", "today-client-work", "today-risks"]) {
      await expect(page.locator(`[data-slot="${gone}"]`)).toHaveCount(0);
    }
    // One count: the heading's number and the Approvals badge (capped at 99+).
    const heading = await page.locator('[data-slot="today-approvals"] h2').first().textContent();
    const count = Number(/·\s*(\d+)/.exec(heading ?? "")?.[1]);
    // The badge's shown number (its screen-reader words, "5 waiting", follow it).
    const badge = /^\s*(\d+\+?)/.exec(
      (await page
        .locator('[data-nav="approvals"] [data-slot="nav-badge"]:visible')
        .first()
        .textContent()) ?? "",
    )?.[1];
    expect(count).toBeGreaterThanOrEqual(2);
    expect(badge).toBe(count > 99 ? "99+" : String(count));
    // One budget of five rows for the whole block, the Owner's own tasks included (M3); "+n more", the
    // card's last row, is the heading's count less the items on screen, so they always agree (S6).
    const list = page.locator('[data-slot="today-approval-rows"]:visible');
    expect(
      await list.locator(':scope > li:not([data-slot^="today-see-all-"])').count(),
    ).toBeLessThanOrEqual(5);
    const onScreen = Number(await list.getAttribute("data-shown-items"));
    const moreLink = page.locator('[data-slot="today-see-all-approvals"]:visible');
    const more =
      (await moreLink.count()) > 0
        ? Number(/^\+(\d+) more$/.exec(await moreLink.innerText())?.[1])
        : 0;
    expect(onScreen + more, "heading = items on screen + n more").toBe(count);
    // Attendance: "in" counts a started day waiting for the Owner; never "Waiting · Present", and
    // the wait itself is said once, above.
    const attendance = page.locator('[data-slot="today-attendance-row"]');
    const inToday = await attendance
      .locator('[data-slot="today-attendance-fact"][data-fact="in"]')
      .innerText();
    expect(Number(/^(\d+) in$/.exec(inToday)?.[1])).toBeGreaterThanOrEqual(2);
    await expect(attendance).not.toContainText(/await|waiting/i);
  });

  test("names stay readable at 375, 412 and 430 px and 130 and 200 % text (v3.2.1; first names since 22 Dec 2026)", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "desktop", "the phone widths");
    await routineDays(info);
    await page.goto("/today");
    await hydrated(page);
    const list = page.locator('[data-slot="today-approval-rows"]:visible');
    await expect(list).toBeVisible();
    for (const width of [375, 412, 430]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scale of [100, 130, 200]) {
        await page.evaluate((percent) => {
          document.documentElement.style.fontSize = `${percent}%`;
        }, scale);
        await expectNoHorizontalScroll(page);
        // Every name, kind and detail on screen: never cut below 64 px (a name cut to "R" fails).
        const squeezed = await list
          .locator(
            '[data-slot="approval-title"], [data-slot="approval-detail"], [data-slot="routine-days-label"]',
          )
          .evaluateAll((els) =>
            els
              .filter((el) => {
                const box = el.getBoundingClientRect();
                if (box.width === 0) return false;
                const cut = el.scrollWidth > el.clientWidth + 1;
                return cut && el.clientWidth < 64;
              })
              .map((el) => `"${el.textContent?.trim().slice(0, 30)}" ${el.clientWidth}px`),
          );
        expect(squeezed, `${width} px at ${scale} %: nothing cut below 64 px`).toEqual([]);
        if (scale === 100) {
          // v3.4 (owner, from staging v3.2.1): line 2 wraps to two lines before an ellipsis, so at
          // the default text size no row's line 2 is cut; an attendance row has no kind before it.
          const lines = await list.locator(":scope > li").evaluateAll((rows) =>
            rows.map((row) => {
              const detail = row.querySelector<HTMLElement>('[data-slot="approval-detail"]');
              return {
                kind: row.querySelector('[data-slot="approval-kind"]')?.textContent?.trim() ?? "",
                text: detail?.textContent?.trim() ?? "",
                cut: detail ? detail.scrollHeight > detail.clientHeight + 1 : false,
              };
            }),
          );
          expect(
            lines.filter((line) => line.cut).map((line) => line.text),
            `${width} px: no line 2 cut`,
          ).toEqual([]);
          for (const line of lines.filter((row) => /^(Present|Absent)\b/.test(row.text))) {
            expect(line.kind, `"${line.text}" has no kind before it`).toBe("");
          }
          // At the default text size the name is whole (ellipsis only when it truly cannot fit).
          for (const [index, words] of rowNames.entries()) {
            const n = index === 0 ? 1 : 2;
            const title = list.locator('[data-slot="approval-title"]').filter({ hasText: words });
            if ((await title.count()) === 0) continue;
            // Whole, or cut only when it fills its line (beside the button there is no more room).
            const fits = await title.first().evaluate((el) => {
              const whole = el.scrollWidth <= el.clientWidth + 1;
              const line = el.parentElement?.getBoundingClientRect().width ?? 0;
              return whole || el.getBoundingClientRect().width >= line - 24;
            });
            expect(
              fits,
              `${nameOf(info, n)} whole, or cut only at its line's end, at ${width} px`,
            ).toBe(true);
          }
        }
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
    }
  });
});
