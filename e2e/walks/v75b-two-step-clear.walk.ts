import { expect, test } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";

const say = (line: string) => process.stdout.write(`walk: ${line}\n`);

/** The Owner, the test Admin and the test Crew member, whose hands walked it. More than these is somebody else's: look first. */
const EXPECTED = 3;

/**
 * After a walk by hand of two-step sign-in: the authenticator apps it left on staging go. It takes nothing from
 * anybody who has it on, and nothing at all when more people have an app than walked. It says numbers only.
 */
test("the test codes of the walk are taken back", async ({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  // Two counts of the whole team, over the network.
  test.setTimeout(2 * 60_000);
  const { service } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const stands = async () => {
    const { data, error } = await service.from("members").select("id, second_step_since");
    if (error || !data) throw new Error("the members were not read");
    const apps: { id: string; userId: string }[] = [];
    // Auth answers for one person at a time: ten questions at once, or a team takes longer than a test may.
    for (let from = 0; from < data.length; from += 10) {
      const ten = data.slice(from, from + 10).map(async ({ id: userId }) => {
        const listed = await service.auth.admin.mfa.listFactors({ userId });
        // Freelancers have no sign-in, so Auth knows none of them.
        if (listed.error && listed.error.status !== 404) throw new Error("the apps were not read");
        return (listed.data?.factors ?? []).map(({ id }) => ({ id, userId }));
      });
      apps.push(...(await Promise.all(ten)).flat());
    }
    const on = data.filter((person) => person.second_step_since !== null).length;
    const people = new Set(apps.map((app) => app.userId)).size;
    say(`two-step on for ${on} people, ${apps.length} authenticator apps of ${people} people`);
    return { on, apps, people };
  };

  const before = await stands();
  expect(before.on, "nobody has it on").toBe(0);
  expect(before.people, "no more than walked").toBeLessThanOrEqual(EXPECTED);
  for (const app of before.apps) {
    const { error } = await service.auth.admin.mfa.deleteFactor(app);
    expect(error, "taken back").toBeNull();
  }
  say(`${before.apps.length} taken back`);
  const after = await stands();
  expect([after.on, after.apps.length]).toEqual([0, 0]);
});
