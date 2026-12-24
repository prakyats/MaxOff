import { expect, test } from "@playwright/test";

import { stagingClients } from "../../scripts/lib/staging-signin.mjs";

const say = (line: string) => process.stdout.write(`walk: ${line}\n`);

/** The Owner and the test Admin, whose hands walked it. More than these is somebody else's: look first. */
const EXPECTED = 2;

/**
 * After a walk by hand of two-step sign-in: the authenticator apps it left on staging go. It takes nothing from
 * anybody who has it on, and nothing at all when more people have an app than walked. It says numbers only.
 */
test("the test codes of the walk are taken back", async ({}, info) => {
  test.skip(info.project.name.startsWith("phone"), "cleared once");
  const { service } = stagingClients({
    supabaseUrl: process.env.SUPABASE_URL,
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY,
  });
  const stands = async () => {
    const { data, error } = await service.from("members").select("id, second_step_since");
    if (error || !data) throw new Error("the members were not read");
    const apps: { id: string; userId: string }[] = [];
    for (const { id: userId } of data) {
      const listed = await service.auth.admin.mfa.listFactors({ userId });
      // Freelancers have no sign-in, so Auth knows none of them.
      if (listed.error && listed.error.status !== 404) throw new Error("the apps were not read");
      for (const { id } of listed.data?.factors ?? []) apps.push({ id, userId });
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
  const after = await stands();
  expect([after.on, after.apps.length]).toEqual([0, 0]);
});
