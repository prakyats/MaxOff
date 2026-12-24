import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { routeKey } from "./route-key";

const PERSON = "/people/20000000-0000-4000-8000-000000000001";
const CLIENT = "/clients/30000000-0000-4000-8000-000000000001";

describe("routeKey (ARCHITECTURE §14.2 j)", () => {
  it("gives the tabs of one screen one key", () => {
    expect(routeKey("/leave")).toBe("/leave");
    expect(routeKey("/leave/attendance")).toBe("/leave");
    // Extra work & expenses is a screen of its own since 5B decision 3.
    expect(routeKey("/leave/extra-work")).toBe("/leave/extra-work");
    expect(routeKey("/leave/expenses")).toBe("/leave/extra-work");
    expect(routeKey("/leave/expenses")).not.toBe(routeKey("/leave"));
    expect(routeKey(PERSON)).toBe(PERSON);
    expect(routeKey(`${PERSON}/attendance`)).toBe(PERSON);
    expect(routeKey(`${PERSON}/leave`)).toBe(PERSON);
    expect(routeKey(`${PERSON}/month`)).toBe(PERSON);
    expect(routeKey(`${CLIENT}/about`)).toBe(CLIENT);
    // The old tabs' addresses redirect to the two (the calm Clients, 23 Dec 2026).
    expect(routeKey(`${CLIENT}/brand`)).toBe(CLIENT);
    expect(routeKey(`${CLIENT}/activity`)).toBe(CLIENT);
    expect(routeKey(`${CLIENT}/projects`)).toBe(CLIENT);
  });

  it("gives a drill-down its own key, so it can slide", () => {
    expect(routeKey("/people")).not.toBe(routeKey(PERSON));
    expect(routeKey("/today")).not.toBe(routeKey(PERSON));
    expect(routeKey("/settings")).not.toBe(routeKey("/settings/company"));
    expect(routeKey("/clients")).not.toBe(routeKey(CLIENT));
    expect(routeKey(`${CLIENT}/contacts/abc`)).not.toBe(routeKey(CLIENT));
    // A project's page (7.3) is a drill-down from the client's Work.
    expect(routeKey(`${CLIENT}/projects/abc`)).not.toBe(routeKey(CLIENT));
  });

  it("leaves every other path as it is", () => {
    for (const path of ["/today", "/approvals", "/settings/job-titles", "/leave/other"]) {
      expect(routeKey(path)).toBe(path);
    }
  });

  it("covers every tab bar built from ViewLinks to sibling routes", () => {
    // The tab bars that switch routes today; a new one must join `TAB_ROUTES`.
    const leaveTabs = readFileSync("src/app/(main)/(app)/leave/leave-tabs.tsx", "utf8");
    const personNav = readFileSync("src/app/(main)/(app)/people/[id]/person-nav.tsx", "utf8");
    const clientNav = readFileSync("src/app/(main)/(app)/clients/[id]/client-nav.tsx", "utf8");
    expect(leaveTabs).toContain('"/leave/attendance"');
    expect(leaveTabs).toContain('"/leave/extra-work"');
    expect(leaveTabs).toContain('"/leave/expenses"');
    expect(personNav).toContain("/attendance`");
    expect(personNav).toContain("/leave`");
    expect(clientNav).toContain("/about`");
    // The Activity tab left in the v1.8 sweep (History is the header's sheet), Projects and Brand
    // with the calm Clients; their old paths redirect, and routeKey still keys them to the client.
    expect(clientNav).not.toContain("/activity`");
    expect(clientNav).not.toContain("/projects`");
    expect(clientNav).not.toContain("/brand`");
  });
});
